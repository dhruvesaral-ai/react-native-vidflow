package com.dhruv.vidflow;

import android.os.Looper;
import android.os.SystemClock;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.PlayerMessage;
import org.json.JSONException;
import org.json.JSONObject;

/** Native A-B boundary message and repeat controller for Media3 ExoPlayer. */
final class VidFlowLoop {
    private final VidFlowView view;
    private String mode = "off";
    private double startSec = -1;
    private double endSec = -1;
    private int maxCount;
    private int iteration;
    private boolean pauseOnComplete;
    private PlayerMessage boundaryMessage;
    private long lastTriggerMs;

    VidFlowLoop(VidFlowView view) {
        this.view = view;
    }

    void configure(ExoPlayer player, String raw) {
        cancelMessage();
        iteration = 0;
        mode = "off";
        startSec = -1;
        endSec = -1;
        maxCount = 0;
        pauseOnComplete = false;

        if (raw != null && !raw.isEmpty()) {
            try {
                JSONObject obj = new JSONObject(raw);
                mode = obj.optString("mode", "off");
                startSec = obj.optDouble("start", -1);
                endSec = obj.optDouble("end", -1);
                maxCount = Math.max(0, obj.optInt("count", 0));
                pauseOnComplete = obj.optBoolean("pauseOnComplete", false);
            } catch (JSONException ignored) {}
        }

        if (player == null) return;
        player.setRepeatMode("one".equals(mode) ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
        if ("range".equals(mode) && startSec >= 0 && endSec > startSec) {
            scheduleBoundary(player);
        }
    }

    void scheduleBoundary(ExoPlayer player) {
        cancelMessage();
        if (player == null || !"range".equals(mode) || startSec < 0 || endSec <= startSec) return;
        long targetMs = Math.round(endSec * 1000d);
        boundaryMessage = player.createMessage((type, payload) -> onBoundaryReached(player))
            .setLooper(Looper.getMainLooper())
            .setPosition(targetMs)
            .setDeleteAfterDelivery(false)
            .send();
    }

    void checkFallback(ExoPlayer player) {
        if (player == null || !"range".equals(mode) || startSec < 0 || endSec <= startSec) return;
        double posSec = player.getCurrentPosition() / 1000d;
        if (posSec >= endSec) {
            onBoundaryReached(player);
        }
    }

    void onVideoEndRepeat(ExoPlayer player) {
        if (!"one".equals(mode)) return;
        iteration += 1;
        emit("loop_start", iteration);
        if (maxCount > 0 && iteration >= maxCount) {
            mode = "off";
            if (player != null) {
                player.setRepeatMode(Player.REPEAT_MODE_OFF);
                if (pauseOnComplete) {
                    view.paused = true;
                    view.sync();
                }
            }
            emit("loop_complete", iteration);
        }
    }

    private void onBoundaryReached(ExoPlayer player) {
        if (!"range".equals(mode) || player == null) return;
        long now = SystemClock.elapsedRealtime();
        if (now - lastTriggerMs < 250) return;
        lastTriggerMs = now;

        iteration += 1;
        if (maxCount > 0 && iteration >= maxCount) {
            mode = "off";
            cancelMessage();
            if (pauseOnComplete) {
                view.paused = true;
                view.sync();
            }
            emit("loop_complete", iteration);
            return;
        }
        player.seekTo(Math.round(startSec * 1000d));
        emit("loop_start", iteration);
    }

    private void emit(String kind, int count) {
        try {
            view.phase6Event(kind, new JSONObject()
                .put("mode", mode)
                .put("iteration", count)
                .put("start", startSec)
                .put("end", endSec)
                .toString());
        } catch (JSONException ignored) {}
    }

    void cancelMessage() {
        if (boundaryMessage != null) {
            try { boundaryMessage.cancel(); } catch (RuntimeException ignored) {}
            boundaryMessage = null;
        }
    }
}
