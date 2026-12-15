package com.dhruv.vidflow;

import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.*;
import com.facebook.react.uimanager.events.Event;
import java.util.Collections;
import org.json.*;

final class VidFlowView extends PlayerView implements LifecycleEventListener, Player.Listener {
    final ExoPlayer player;
    private final ThemedReactContext context;
    boolean paused = true;
    private boolean disposed, syncing;
    final VidFlowLifecycle lifecycle;
    final VidFlowSecurity security;
    private final Runnable tick = new Runnable() {
        public void run() {
            if (!disposed && player.isPlaying()) { emit("playing",""); postDelayed(this,1000); }
        }
    };

    VidFlowView(ThemedReactContext c) {
        super(c);
        context = c;
        player = new ExoPlayer.Builder(c).build();
        lifecycle=new VidFlowLifecycle(this,c);
        security=new VidFlowSecurity(this,c);
        player.setAudioAttributes(AudioAttributes.DEFAULT, true);
        player.setHandleAudioBecomingNoisy(true);
        setUseController(false);
        setPlayer(player);
        player.addListener(this);
        c.addLifecycleEventListener(this);
    }

    private JSONObject prefs = new JSONObject();
    private String tracks = "";
    private int generation;

    void configure(String json) {
        try {
            JSONObject next = new JSONObject(json==null?"{}":json);
            boolean change = !next.optString("audio").equals(prefs.optString("audio")) ||
                !next.optString("subtitles").equals(prefs.optString("subtitles")) ||
                next.optInt("quality")!=prefs.optInt("quality");
            prefs=next;
            player.setVolume((float)prefs.optDouble("volume",1));
            setResizeMode("fill".equals(prefs.optString("fit")) ?
                androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM :
                androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT);
            if (change) selectTracks();
        } catch(JSONException ignored) { }
    }

    private void selectTracks() {
        int max=prefs.optInt("quality");
        String audio=prefs.optString("audio","auto"),sub=prefs.optString("subtitles","off");
        TrackSelectionParameters.Builder b=player.getTrackSelectionParameters().buildUpon()
            .clearOverrides().setTrackTypeDisabled(C.TRACK_TYPE_TEXT,"off".equals(sub))
            .setMaxVideoSize(Integer.MAX_VALUE,max>0?max:Integer.MAX_VALUE);
        int groupIndex=0;
        for(Tracks.Group g:player.getCurrentTracks().getGroups()){
            for(int i=0;i<g.length;i++){
                String id=groupIndex+":"+i;
                if(g.isTrackSupported(i)&&((g.getType()==C.TRACK_TYPE_AUDIO&&audio.equals(id))||
                    (g.getType()==C.TRACK_TYPE_TEXT&&sub.equals(id)))){
                    b.setOverrideForType(new TrackSelectionOverride(g.getMediaTrackGroup(),i));
                }
            }
            groupIndex++;
        }
        player.setTrackSelectionParameters(b.build());
    }

    @Override public void onTracksChanged(Tracks groups) {
        JSONArray heights=new JSONArray(),audio=new JSONArray(),subs=new JSONArray();
        int groupIndex=0;
        try {
            for(Tracks.Group g:groups.getGroups()){
                for(int i=0;i<g.length;i++){
                    if(!g.isTrackSupported(i))continue;
                    Format f=g.getTrackFormat(i);
                    if(g.getType()==C.TRACK_TYPE_VIDEO && f.height>0) heights.put(f.height);
                    if(g.getType()!=C.TRACK_TYPE_AUDIO && g.getType()!=C.TRACK_TYPE_TEXT)continue;
                    JSONArray list=g.getType()==C.TRACK_TYPE_AUDIO?audio:subs;
                    String label=f.label;
                    if(label==null && f.language!=null)label=java.util.Locale.forLanguageTag(f.language).getDisplayLanguage();
                    list.put(new JSONObject().put("id",groupIndex+":"+i)
                        .put("label",label==null || label.isEmpty()?"Track "+(list.length()+1):label));
                }
                groupIndex++;
            }
            tracks=new JSONObject().put("heights",heights).put("audio",audio).put("subtitles",subs).toString();
            if(player.getPlaybackState()==Player.STATE_READY)emit(player.isPlaying()?"playing":"paused","");
        } catch(JSONException ignored) { tracks=""; }
    }
    @Override public void onPositionDiscontinuity(Player.PositionInfo before,Player.PositionInfo after,int reason) {
        if(reason==Player.DISCONTINUITY_REASON_SEEK)emit(player.isPlaying()?"playing":"paused","");
    }

    void load(String raw) {
        int ticket=++generation;
        security.clearSessionViolations();
        player.stop();
        player.clearMediaItems();
        if (raw == null || raw.isEmpty()) return;
        try {
            JSONObject config = new JSONObject(raw);
            String type = config.getString("type");
            if ("offline".equals(type)) {
                VidFlowService.instance(context);
                String id=config.getString("videoId");
                VidFlowDownloads.worker.execute(()->{
                    try {
                        var row=VidFlowService.index.getDownload(id);
                        VidFlowService.main.post(()->{
                            if(disposed || ticket!=generation) return;
                            try {
                                player.setMediaSource(VidFlowService.offline(row,lifecycle.title()));
                                player.prepare();
                                if (row != null && row.request.keySetId != null) {
                                    security.startOfflineLicenseMonitor(id, row.request.keySetId);
                                }
                                sync();
                            } catch(RuntimeException e) { emit("error","OFFLINE_UNAVAILABLE"); }
                        });
                    } catch(Exception e) {
                        VidFlowService.main.post(()->{
                            if(!disposed && ticket==generation) emit("error","OFFLINE_UNAVAILABLE");
                        });
                    }
                });
                return;
            }
            MediaItem.Builder item = new MediaItem.Builder().setUri(config.getString("uri"))
                .setMimeType("dash".equals(type) ? MimeTypes.APPLICATION_MPD :
                    "hls".equals(type) ? MimeTypes.APPLICATION_M3U8 : MimeTypes.VIDEO_MP4);
            if (config.has("license")) {
                item.setDrmConfiguration(new MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID)
                    .setLicenseUri(config.getString("license")).setForceDefaultLicenseUri(true)
                    .setLicenseRequestHeaders(Collections.singletonMap("pallycon-customdata-v2",config.getString("token")))
                    .build());
            }
            item.setMediaMetadata(new MediaMetadata.Builder().setTitle(lifecycle.title()).build());
            player.setMediaItem(item.build());
            player.prepare();
            sync();
        } catch (JSONException | IllegalArgumentException e) { emit("error","INVALID_SOURCE"); }
    }

    void sync() {
        if (disposed) return;
        syncing=true;
        try { player.setPlayWhenReady(!paused && lifecycle.shouldPlay() && security.shouldPlay()); }
        finally { syncing=false; }
    }
    void updateSurfaceVisibility() {
        android.view.View surface = getVideoSurfaceView();
        if (surface != null) {
            surface.setVisibility(security.shouldObscure() ? android.view.View.INVISIBLE : android.view.View.VISIBLE);
        }
    }
    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        security.onAttached();
    }
    @Override protected void onDetachedFromWindow() {
        security.onDetached();
        super.onDetachedFromWindow();
    }
    @Override public void onPlayWhenReadyChanged(boolean play,int reason) {
        if (disposed || syncing || paused==!play) return;
        if (reason==Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST ||
            reason==Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE ||
            reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY ||
            reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) {
            paused=!play;
            lifecycleEvent("transport",play?"play":"pause");
        }
    }
    @Override public void onMediaItemTransition(MediaItem item,int reason) {
        if(item!=null) lifecycle.updateTitle();
    }
    @Override public void onVideoSizeChanged(VideoSize size) { lifecycle.refresh(); }
    public void onHostPause() { lifecycle.pause(); security.onHostPause(); }
    public void onHostResume() { lifecycle.resume(); security.onHostResume(); }
    public void onHostDestroy() { dispose(); }
    void dispose() {
        if (disposed) return;
        disposed=true;
        security.dispose();
        lifecycle.dispose();
        removeCallbacks(tick);
        context.removeLifecycleEventListener(this);
        player.removeListener(this);
        setPlayer(null);
        player.release();
    }
    public void onPlayerError(PlaybackException e) {
        security.handlePlaybackError(e);
        emit("error", e.getErrorCodeName());
    }
    public void onPlaybackStateChanged(int state) {
        if (state==Player.STATE_ENDED) emit("ended","");
        if (state==Player.STATE_BUFFERING) emit("buffering","");
        if (state==Player.STATE_READY) emit("ready","");
    }
    public void onIsPlayingChanged(boolean playing) {
        lifecycle.refresh();
        removeCallbacks(tick);
        if (playing) post(tick);
        else if (player.getPlaybackState()==Player.STATE_READY) emit("paused","");
    }
    void lifecycleEvent(String event,String value) {
        if (disposed || getId()==NO_ID) return;
        var dispatcher=UIManagerHelper.getEventDispatcherForReactTag(context,getId());
        if (dispatcher==null) return;
        WritableMap data=Arguments.createMap();
        data.putString("event",event);
        data.putString("value",value);
        dispatcher.dispatchEvent(new PlaybackEvent(UIManagerHelper.getSurfaceId(context),getId(),data,"topLifecycle"));
    }
    void securityEvent(String event,String value) {
        if (disposed || getId()==NO_ID) return;
        var dispatcher=UIManagerHelper.getEventDispatcherForReactTag(context,getId());
        if (dispatcher==null) return;
        WritableMap data=Arguments.createMap();
        data.putString("event",event);
        data.putString("value",value);
        dispatcher.dispatchEvent(new PlaybackEvent(UIManagerHelper.getSurfaceId(context),getId(),data,"topSecurity"));
    }
    private void emit(String state,String error) {
        var dispatcher = UIManagerHelper.getEventDispatcherForReactTag(context,getId());
        if (disposed || dispatcher==null || getId()==NO_ID) return;
        WritableMap data = Arguments.createMap();
        data.putString("state",state);
        data.putDouble("buffered",Math.max(0,player.getBufferedPosition())/1000d);
        data.putString("tracks",tracks);
        data.putString("error",error);
        data.putDouble("position",Math.max(0,player.getCurrentPosition())/1000d);
        data.putDouble("duration",Math.max(0,player.getDuration())/1000d);
        dispatcher.dispatchEvent(new PlaybackEvent(UIManagerHelper.getSurfaceId(context),getId(),data,"topPlayback"));
    }
    private static class PlaybackEvent extends Event<PlaybackEvent> {
        private final WritableMap data;
        private final String name;
        PlaybackEvent(int surface,int id,WritableMap value,String type) { super(surface,id); data=value; name=type; }
        public String getEventName() { return name; }
        public boolean canCoalesce() { return false; }
        protected WritableMap getEventData() { return data; }
    }
}
