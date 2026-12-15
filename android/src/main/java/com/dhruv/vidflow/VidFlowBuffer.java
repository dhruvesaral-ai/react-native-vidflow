package com.dhruv.vidflow;

import androidx.media3.exoplayer.DefaultLoadControl;
import org.json.JSONException;
import org.json.JSONObject;

/** Validates and builds Media3 DefaultLoadControl configurations. */
final class VidFlowBuffer {
    int minBufferMs = DefaultLoadControl.DEFAULT_MIN_BUFFER_MS;
    int maxBufferMs = DefaultLoadControl.DEFAULT_MAX_BUFFER_MS;
    int bufferForPlaybackMs = DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_MS;
    int bufferForPlaybackAfterRebufferMs = DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS;
    int backBufferMs = 10000;

    boolean configure(String raw) {
        if (raw == null || raw.isEmpty()) return false;
        try {
            JSONObject obj = new JSONObject(raw);
            int nextPlayback = Math.max(250, obj.optInt("bufferForPlaybackMs", DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_MS));
            int nextRebuffer = Math.max(nextPlayback, obj.optInt("bufferForPlaybackAfterRebufferMs", DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS));
            int nextMin = Math.max(nextRebuffer, obj.optInt("minBufferMs", DefaultLoadControl.DEFAULT_MIN_BUFFER_MS));
            int nextMax = Math.max(nextMin, obj.optInt("maxBufferMs", DefaultLoadControl.DEFAULT_MAX_BUFFER_MS));
            int nextBack = Math.max(0, obj.optInt("backBufferMs", 10000));

            boolean changed = nextMin != minBufferMs
                || nextMax != maxBufferMs
                || nextPlayback != bufferForPlaybackMs
                || nextRebuffer != bufferForPlaybackAfterRebufferMs
                || nextBack != backBufferMs;

            minBufferMs = nextMin;
            maxBufferMs = nextMax;
            bufferForPlaybackMs = nextPlayback;
            bufferForPlaybackAfterRebufferMs = nextRebuffer;
            backBufferMs = nextBack;
            return changed;
        } catch (JSONException ignored) {
            return false;
        }
    }

    DefaultLoadControl buildLoadControl() {
        return new DefaultLoadControl.Builder()
            .setBufferDurationsMs(minBufferMs, maxBufferMs, bufferForPlaybackMs, bufferForPlaybackAfterRebufferMs)
            .setBackBuffer(backBufferMs, false)
            .build();
    }
}
