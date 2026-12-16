package com.dhruv.vidflow;

import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.*;
import com.facebook.react.uimanager.events.Event;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import org.json.*;

final class VidFlowView extends PlayerView implements LifecycleEventListener, Player.Listener {
    ExoPlayer player;
    private final ThemedReactContext context;
    boolean paused = true;
    private boolean disposed, syncing;
    final VidFlowLifecycle lifecycle;
    final VidFlowSecurity security;
    private final VidFlowBuffer buffer = new VidFlowBuffer();
    private final VidFlowAnalyticsNative analytics = new VidFlowAnalyticsNative();
    private final VidFlowNetwork network;
    private final VidFlowLoop loop;
    private final VidFlowFrames frames;

    private JSONObject prefs = new JSONObject();
    private String lastTracks = "";
    private String lastConfigRaw = "";
    private String lastRepeatRaw = "";
    private String currentMediaUri = "";
    private boolean currentIsDrm;
    private float currentSpeed = 1f;
    private int progressIntervalMs = 1000;
    private int generation;
    private String lastCommandTicket = "";

    private final Runnable tick = new Runnable() {
        public void run() {
            if (!disposed && player != null && player.isPlaying()) {
                loop.checkFallback(player);
                emit("playing", "");
                postDelayed(this, progressIntervalMs);
            }
        }
    };

    VidFlowView(ThemedReactContext c) {
        super(c);
        context = c;
        network = new VidFlowNetwork(this, c);
        loop = new VidFlowLoop(this);
        frames = new VidFlowFrames(this, c);
        lifecycle = new VidFlowLifecycle(this, c);
        security = new VidFlowSecurity(this, c);
        setUseController(false);
        buildPlayer(0);
        c.addLifecycleEventListener(this);
    }

    private void buildPlayer(long restorePositionMs) {
        if (player != null) {
            loop.cancelMessage();
            player.removeListener(this);
            player.removeAnalyticsListener(analytics);
            setPlayer(null);
            player.release();
        }
        player = new ExoPlayer.Builder(context)
            .setLoadControl(buffer.buildLoadControl())
            .build();
        player.setAudioAttributes(AudioAttributes.DEFAULT, true);
        player.setHandleAudioBecomingNoisy(true);
        player.setPlaybackSpeed(currentSpeed);
        player.addListener(this);
        player.addAnalyticsListener(analytics);
        setPlayer(player);
        if (restorePositionMs > 0) {
            player.seekTo(restorePositionMs);
        }
    }

    void setBufferConfig(String raw) {
        if (disposed) return;
        if (!buffer.configure(raw)) return;
        long restorePos = player != null ? Math.max(0, player.getCurrentPosition()) : 0;
        if (pendingSeekId != null) seekIssued = discontinuity = false;
        buildPlayer(restorePos);
        if (!lastConfigRaw.isEmpty()) {
            loadInternal(lastConfigRaw, restorePos);
        }
        loop.configure(player, lastRepeatRaw);
        VidFlowTracks.apply(player, prefs);
        sync();
    }

    void setRepeatConfig(String raw) {
        lastRepeatRaw = raw == null ? "" : raw;
        loop.configure(player, lastRepeatRaw);
    }

    void setPreloadConfiguration(String raw) {
        if (disposed || raw == null || raw.isEmpty()) return;
        try {
            JSONObject cfg = new JSONObject(raw);
            if ("offline".equals(cfg.optString("type")) || cfg.has("license")) return;
            String uri = cfg.optString("uri", "");
            if (!uri.startsWith("https://")) return;
            VidFlowDownloads.worker.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(uri).openConnection();
                    conn.setRequestMethod("HEAD");
                    conn.setConnectTimeout(4000);
                    conn.setReadTimeout(4000);
                    conn.getResponseCode();
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        } catch (JSONException ignored) {}
    }

    void setSpeed(double speed) {
        currentSpeed = speed > 0 ? (float) speed : 1f;
        if (player != null) player.setPlaybackSpeed(currentSpeed);
    }

    private String sourceId = "", settledSeekId = "", stagedSeek, pendingSeekId;
    private long targetMs;
    private boolean seekIssued, discontinuity;
    private final Runnable seekTimeout = () -> {
        if (pendingSeekId != null && !disposed) finishSeek();
    };

    void stageSeek(String request) { stagedSeek = request; }

    void commitSeek() {
        String raw = stagedSeek;
        stagedSeek = null;
        if (disposed || raw == null || raw.isEmpty()) return;
        String[] parts = raw.split(":", 3);
        if (parts.length != 3 || !sourceId.equals(parts[0])) return;
        if (parts[1].equals(pendingSeekId) || parts[1].equals(settledSeekId)) return;
        clearSeek();
        pendingSeekId = parts[1];
        try {
            double seconds = Double.parseDouble(parts[2]);
            if (!Double.isFinite(seconds) || seconds < 0) { finishSeek(); return; }
            targetMs = Math.round(seconds * 1000);
            postDelayed(seekTimeout, 12000);
            issueSeek();
        } catch (NumberFormatException invalid) { finishSeek(); }
    }

    private void issueSeek() {
        if (pendingSeekId == null || seekIssued || player == null ||
            player.getCurrentTimeline().isEmpty() || player.getPlaybackState() == Player.STATE_IDLE) return;
        // A placeholder timeline during preparation may not yet be seekable.
        if (!player.isCurrentMediaItemSeekable()) {
            if (player.getPlaybackState() == Player.STATE_READY) finishSeek();
            return;
        }
        long duration = player.getDuration();
        if (duration != C.TIME_UNSET && duration >= 0) targetMs = Math.min(targetMs, duration);
        seekIssued = true;
        try {
            player.setSeekParameters(androidx.media3.exoplayer.SeekParameters.EXACT);
            player.seekTo(targetMs);
            loop.scheduleBoundary(player);
            // Same-position seeks may not produce a discontinuity.
            reconcileSeek();
        } catch (RuntimeException ex) { finishSeek(); }
    }

    private void reconcileSeek() {
        if (!seekIssued || player == null) return;
        int state = player.getPlaybackState();
        if (state != Player.STATE_READY && state != Player.STATE_ENDED) return;
        if (discontinuity || Math.abs(player.getCurrentPosition() - targetMs) <= 100) finishSeek();
    }

    private void clearSeek() {
        removeCallbacks(seekTimeout);
        pendingSeekId = null;
        seekIssued = discontinuity = false;
    }

    private void finishSeek() {
        if (pendingSeekId == null) return;
        settledSeekId = pendingSeekId;
        clearSeek();
        if (player == null || disposed) return;
        int state = player.getPlaybackState();
        emit(state == Player.STATE_BUFFERING ? "buffering" :
            state == Player.STATE_ENDED ? "ended" : player.isPlaying() ? "playing" : "paused", "");
    }

    void runCommand(String raw) {
        if (disposed || raw == null || raw.isEmpty() || raw.equals(lastCommandTicket)) return;
        lastCommandTicket = raw;
        String[] parts = raw.split(":", 3);
        if (parts.length < 2) return;
        String cmd = parts[1];
        String arg = parts.length >= 3 ? parts[2] : "";
        if (pendingSeekId != null && ("seekToLiveEdge".equals(cmd) || "stop".equals(cmd))) finishSeek();
        if ("seekToLiveEdge".equals(cmd)) {
            VidFlowLive.seekToLiveEdge(player);
        } else if ("stop".equals(cmd)) {
            paused = true;
            if (player != null) {
                player.stop();
                player.clearMediaItems();
            }
        } else if ("extractFrame".equals(cmd)) {
            try {
                frames.extract(currentMediaUri, currentIsDrm, Double.parseDouble(arg));
            } catch (NumberFormatException ignored) {}
        } else if ("exitPip".equals(cmd)) {
            phase6Event("unsupported", "exitPip");
        }
    }

    void configure(String json) {
        try {
            JSONObject next = new JSONObject(json == null ? "{}" : json);
            boolean change = !next.optString("audio").equals(prefs.optString("audio"))
                || !next.optString("subtitles").equals(prefs.optString("subtitles"))
                || !next.optString("preferredAudioLanguage").equals(prefs.optString("preferredAudioLanguage"))
                || next.optInt("quality") != prefs.optInt("quality")
                || next.optInt("minHeight") != prefs.optInt("minHeight")
                || next.optInt("maxBitrate") != prefs.optInt("maxBitrate");
            boolean sound = next.optBoolean("muted") != prefs.optBoolean("muted")
                || Double.compare(next.optDouble("volume", 1), prefs.optDouble("volume", 1)) != 0;
            boolean resize = !next.optString("fit").equals(prefs.optString("fit"));
            prefs = next;
            progressIntervalMs = Math.max(250, Math.min(10000, prefs.optInt("progressIntervalMs", 1000)));
            if (resize) setResizeMode("fill".equals(prefs.optString("fit"))
                ? androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                : androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT);
            if (change) VidFlowTracks.apply(player, prefs);
            else if (sound) VidFlowTracks.applyVolume(player, prefs);
        } catch (JSONException ignored) {}
    }

    @Override public void onTracksChanged(Tracks groups) {
        String serialized = VidFlowTracks.serialize(groups);
        if (!serialized.equals(lastTracks)) {
            lastTracks = serialized;
            emitTracks(serialized);
        }
        VidFlowTracks.apply(player, prefs);
        if (player.getPlaybackState() == Player.STATE_READY) {
            emit(player.isPlaying() ? "playing" : "paused", "");
        }
    }

    @Override public void onPositionDiscontinuity(Player.PositionInfo before, Player.PositionInfo after, int reason) {
        if (reason == Player.DISCONTINUITY_REASON_SEEK || reason == Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT) {
            if (seekIssued) {
                // A later request may already own the player when this callback arrives.
                if (Math.abs(after.positionMs - targetMs) <= 100) discontinuity = true;
                reconcileSeek();
            } else if (pendingSeekId == null) {
                emit(player.getPlaybackState() == Player.STATE_BUFFERING ? "buffering" :
                    player.isPlaying() ? "playing" : "paused", "");
            }
        }
        if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION) {
            loop.onVideoEndRepeat(player);
        }
    }

    void load(String raw) {
        clearSeek();
        settledSeekId = "";
        sourceId = "";
        lastConfigRaw = raw == null ? "" : raw;
        loadInternal(lastConfigRaw, 0);
    }

    private void loadInternal(String raw, long restorePositionMs) {
        int ticket = ++generation;
        frames.cancel();
        security.clearSessionViolations();
        analytics.markLoadStart();
        lastTracks = "";
        currentMediaUri = "";
        currentIsDrm = false;
        if (player == null) return;
        player.stop();
        player.clearMediaItems();
        if (raw == null || raw.isEmpty()) return;
        try {
            JSONObject config = new JSONObject(raw);
            sourceId = config.optString("sourceId", "");
            String type = config.getString("type");
            if ("offline".equals(type)) {
                VidFlowService.instance(context);
                String id = config.getString("videoId");
                VidFlowDownloads.worker.execute(() -> {
                    try {
                        var row = VidFlowService.index.getDownload(id);
                        VidFlowService.main.post(() -> {
                            if (disposed || ticket != generation || player == null) return;
                            try {
                                if (row != null) {
                                    currentMediaUri = row.request.uri.toString();
                                    currentIsDrm = row.request.keySetId != null;
                                }
                                player.setMediaSource(VidFlowService.offline(row, lifecycle.title()));
                                player.prepare();
                                if (restorePositionMs > 0) player.seekTo(restorePositionMs);
                                if (row != null && row.request.keySetId != null) {
                                    security.startOfflineLicenseMonitor(id, row.request.keySetId);
                                }
                                loop.configure(player, lastRepeatRaw);
                                sync();
                            } catch (RuntimeException e) { emit("error", "OFFLINE_UNAVAILABLE"); }
                        });
                    } catch (Exception e) {
                        VidFlowService.main.post(() -> {
                            if (!disposed && ticket == generation) emit("error", "OFFLINE_UNAVAILABLE");
                        });
                    }
                });
                return;
            }
            currentMediaUri = config.getString("uri");
            currentIsDrm = config.has("license");
            MediaItem.Builder item = new MediaItem.Builder().setUri(currentMediaUri)
                .setMimeType("dash".equals(type) ? MimeTypes.APPLICATION_MPD :
                    "hls".equals(type) ? MimeTypes.APPLICATION_M3U8 : MimeTypes.VIDEO_MP4);
            if (currentIsDrm) {
                item.setDrmConfiguration(new MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID)
                    .setLicenseUri(config.getString("license")).setForceDefaultLicenseUri(true)
                    .setLicenseRequestHeaders(Collections.singletonMap("pallycon-customdata-v2", config.getString("token")))
                    .build());
            }
            item.setMediaMetadata(new MediaMetadata.Builder().setTitle(lifecycle.title()).build());
            player.setMediaItem(item.build());
            player.prepare();
            if (restorePositionMs > 0) player.seekTo(restorePositionMs);
            loop.configure(player, lastRepeatRaw);
            sync();
        } catch (JSONException | IllegalArgumentException e) { emit("error", "INVALID_SOURCE"); }
    }

    void sync() {
        if (disposed || player == null) return;
        syncing = true;
        try { player.setPlayWhenReady(!paused && lifecycle.shouldPlay() && security.shouldPlay()); }
        finally { syncing = false; }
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
        network.start();
    }

    @Override protected void onDetachedFromWindow() {
        network.stop();
        security.onDetached();
        super.onDetachedFromWindow();
    }

    @Override public void onPlayWhenReadyChanged(boolean play, int reason) {
        if (disposed || syncing || paused == !play) return;
        if (reason == Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST
            || reason == Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE
            || reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY
            || reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) {
            paused = !play;
            lifecycleEvent("transport", play ? "play" : "pause");
        }
    }

    @Override public void onMediaItemTransition(MediaItem item, int reason) {
        if (item != null) lifecycle.updateTitle();
    }

    @Override public void onVideoSizeChanged(VideoSize size) { lifecycle.refresh(); }
    public void onHostPause() { lifecycle.pause(); security.onHostPause(); }
    public void onHostResume() { lifecycle.resume(); security.onHostResume(); }
    public void onHostDestroy() { dispose(); }

    void dispose() {
        if (disposed) return;
        disposed = true;
        clearSeek();
        frames.cancel();
        loop.cancelMessage();
        network.stop();
        security.dispose();
        lifecycle.dispose();
        removeCallbacks(tick);
        context.removeLifecycleEventListener(this);
        if (player != null) {
            player.removeListener(this);
            player.removeAnalyticsListener(analytics);
            setPlayer(null);
            player.release();
        }
    }

    public void onPlayerError(PlaybackException e) {
        security.handlePlaybackError(e);
        int status = 0;
        Throwable cause = e;
        for (int depth = 0; cause != null && depth < 16; depth++, cause = cause.getCause()) {
            if (cause instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) {
                status = ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) cause).responseCode;
                break;
            }
        }
        emit("error", e.getErrorCodeName(), status);
    }

    public void onPlaybackStateChanged(int state) {
        if (disposed || player == null) return;
        if (state == Player.STATE_READY && pendingSeekId != null) {
            issueSeek();
            reconcileSeek();
            return;
        }
        if (state == Player.STATE_ENDED && seekIssued) { reconcileSeek(); return; }
        if (state == Player.STATE_ENDED) emit("ended", "");
        if (state == Player.STATE_BUFFERING) emit("buffering", "");
        if (state == Player.STATE_READY) emit("ready", "");
    }

    public void onIsPlayingChanged(boolean playing) {
        lifecycle.refresh();
        removeCallbacks(tick);
        if (playing) post(tick);
        else if (player != null && player.getPlaybackState() == Player.STATE_READY) emit("paused", "");
    }

    private void dispatchDirect(String eventName, WritableMap data) {
        if (disposed || getId() == NO_ID) return;
        var dispatcher = UIManagerHelper.getEventDispatcherForReactTag(context, getId());
        if (dispatcher == null) return;
        dispatcher.dispatchEvent(new PlaybackEvent(UIManagerHelper.getSurfaceId(context), getId(), data, eventName));
    }

    void lifecycleEvent(String event, String value) {
        WritableMap data = Arguments.createMap();
        data.putString("event", event);
        data.putString("value", value);
        dispatchDirect("topLifecycle", data);
    }

    void securityEvent(String event, String value) {
        WritableMap data = Arguments.createMap();
        data.putString("event", event);
        data.putString("value", value);
        dispatchDirect("topSecurity", data);
    }

    void phase6Event(String event, String value) {
        WritableMap data = Arguments.createMap();
        data.putString("event", event);
        data.putString("value", value);
        dispatchDirect("topPhase6", data);
    }

    private void emitTracks(String tracksJson) {
        WritableMap data = Arguments.createMap();
        data.putString("tracks", tracksJson);
        dispatchDirect("topTracks", data);
    }

    private void emit(String state, String error) {
        emit(state, error, 0);
    }

    private void emit(String state, String error, int status) {
        if (disposed || player == null) return;
        VidFlowLive.Snapshot live = VidFlowLive.read(player);
        WritableMap data = Arguments.createMap();
        if ("error".equals(state) && pendingSeekId != null) {
            settledSeekId = pendingSeekId;
            clearSeek();
        }
        data.putString("sourceId", sourceId);
        data.putString("settledSeekId", settledSeekId);
        data.putString("state", state);
        data.putDouble("buffered", Math.max(0, player.getBufferedPosition()) / 1000d);
        data.putString("tracks", "");
        data.putString("error", error);
        data.putDouble("httpStatus", status);
        data.putDouble("position", Math.max(0, player.getCurrentPosition()) / 1000d);
        data.putDouble("duration", Math.max(0, player.getDuration()) / 1000d);
        data.putBoolean("isLive", live.isLive);
        data.putDouble("seekableStart", live.seekableStart);
        data.putDouble("seekableEnd", live.seekableEnd);
        data.putDouble("liveLatencyMs", live.liveLatencyMs);
        data.putDouble("bitrate", analytics.averageBitrate);
        data.putDouble("droppedFrames", analytics.droppedFrames);
        data.putDouble("videoWidth", analytics.videoWidth);
        data.putDouble("videoHeight", analytics.videoHeight);
        data.putDouble("startupLatencyMs", analytics.startupLatencyMs);
        dispatchDirect("topPlayback", data);
    }

    private static class PlaybackEvent extends Event<PlaybackEvent> {
        private final WritableMap data;
        private final String name;
        PlaybackEvent(int surface, int id, WritableMap value, String type) { super(surface, id); data = value; name = type; }
        public String getEventName() { return name; }
        public boolean canCoalesce() { return false; }
        protected WritableMap getEventData() { return data; }
    }
}
