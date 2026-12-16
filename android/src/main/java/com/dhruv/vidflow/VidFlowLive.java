package com.dhruv.vidflow;

import androidx.media3.common.C;
import androidx.media3.common.Player;
import androidx.media3.common.Timeline;
import androidx.media3.exoplayer.ExoPlayer;

/** Computes live stream window, seekable bounds, and live-edge status. */
final class VidFlowLive {
    static final class Snapshot {
        boolean isLive;
        double seekableStart;
        double seekableEnd;
        double liveLatencyMs = -1;
    }

    static Snapshot read(ExoPlayer player) {
        Snapshot s = new Snapshot();
        if (player == null) return s;
        boolean live = player.isCurrentMediaItemLive();
        s.isLive = live;
        Timeline timeline = player.getCurrentTimeline();
        if (!timeline.isEmpty()) {
            Timeline.Window window = new Timeline.Window();
            timeline.getWindow(player.getCurrentMediaItemIndex(), window);
            long durMs = window.getDurationMs();
            if (window.isSeekable && durMs != C.TIME_UNSET && durMs >= 0) {
                s.seekableStart = 0;
                s.seekableEnd = durMs / 1000d;
            }
        }
        long offset = player.getCurrentLiveOffset();
        if (live && offset != C.TIME_UNSET && offset >= 0) {
            s.liveLatencyMs = offset;
        }
        return s;
    }

    static void seekToLiveEdge(ExoPlayer player) {
        if (player == null) return;
        if (player.isCurrentMediaItemLive() && player.isCurrentMediaItemSeekable()) {
            player.seekToDefaultPosition();
        }
    }
}
