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
    private boolean background, disposed;
    private final Runnable tick = new Runnable() {
        public void run() {
            if (!disposed && player.isPlaying()) { emit("playing",""); postDelayed(this,1000); }
        }
    };

    VidFlowView(ThemedReactContext c) {
        super(c);
        context = c;
        player = new ExoPlayer.Builder(c).build();
        player.setAudioAttributes(AudioAttributes.DEFAULT, true);
        player.setHandleAudioBecomingNoisy(true);
        setUseController(false);
        setPlayer(player);
        player.addListener(this);
        c.addLifecycleEventListener(this);
    }

    private int generation;

    void load(String raw) {
        int ticket=++generation;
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
                                player.setMediaSource(VidFlowService.offline(row));
                                player.prepare();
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
            player.setMediaItem(item.build());
            player.prepare();
            sync();
        } catch (JSONException | IllegalArgumentException e) { emit("error","INVALID_SOURCE"); }
    }

    void sync() { if (!disposed) player.setPlayWhenReady(!paused && !background); }
    public void onHostPause() { background=true; sync(); }
    public void onHostResume() { background=false; sync(); }
    public void onHostDestroy() { dispose(); }
    void dispose() {
        if (disposed) return;
        disposed=true;
        removeCallbacks(tick);
        context.removeLifecycleEventListener(this);
        player.removeListener(this);
        setPlayer(null);
        player.release();
    }
    public void onPlayerError(PlaybackException e) { emit("error", e.getErrorCodeName()); }
    public void onPlaybackStateChanged(int state) {
        if (state==Player.STATE_ENDED) emit("ended","");
        if (state==Player.STATE_BUFFERING) emit("buffering","");
        if (state==Player.STATE_READY) emit("ready","");
    }
    public void onIsPlayingChanged(boolean playing) {
        removeCallbacks(tick);
        if (playing) post(tick);
        else if (player.getPlaybackState()==Player.STATE_READY) emit("paused","");
    }
    private void emit(String state,String error) {
        var dispatcher = UIManagerHelper.getEventDispatcherForReactTag(context,getId());
        if (disposed || dispatcher==null || getId()==NO_ID) return;
        WritableMap data = Arguments.createMap();
        data.putString("state",state);
        data.putString("error",error);
        data.putDouble("position",Math.max(0,player.getCurrentPosition())/1000d);
        data.putDouble("duration",Math.max(0,player.getDuration())/1000d);
        dispatcher.dispatchEvent(new PlaybackEvent(UIManagerHelper.getSurfaceId(context),getId(),data));
    }
    private static class PlaybackEvent extends Event<PlaybackEvent> {
        private final WritableMap data;
        PlaybackEvent(int surface,int id,WritableMap value) { super(surface,id); data=value; }
        public String getEventName() { return "topPlayback"; }
        public boolean canCoalesce() { return false; }
        protected WritableMap getEventData() { return data; }
    }
}

