package com.dhruv.vidflow;

import android.os.SystemClock;
import androidx.media3.common.Format;
import androidx.media3.common.VideoSize;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.source.LoadEventInfo;
import androidx.media3.exoplayer.source.MediaLoadData;

/** Collects native Media3 startup latency, bitrate, resolution, and dropped-frame metrics. */
final class VidFlowAnalyticsNative implements AnalyticsListener {
    private long loadStartedMs;
    double startupLatencyMs = -1;
    double averageBitrate = -1;
    int videoWidth;
    int videoHeight;
    long droppedFrames;

    void markLoadStart() {
        loadStartedMs = SystemClock.elapsedRealtime();
        startupLatencyMs = -1;
        averageBitrate = -1;
        videoWidth = 0;
        videoHeight = 0;
        droppedFrames = 0;
    }

    @Override public void onRenderedFirstFrame(EventTime eventTime, Object output, long renderTimeMs) {
        if (startupLatencyMs < 0 && loadStartedMs > 0) {
            startupLatencyMs = Math.max(0, SystemClock.elapsedRealtime() - loadStartedMs);
        }
    }

    @Override public void onDroppedVideoFrames(EventTime eventTime, int droppedFramesCount, long elapsedMs) {
        if (droppedFramesCount > 0) {
            droppedFrames += droppedFramesCount;
        }
    }

    @Override public void onVideoSizeChanged(EventTime eventTime, VideoSize videoSize) {
        if (videoSize != null && videoSize.width > 0 && videoSize.height > 0) {
            videoWidth = videoSize.width;
            videoHeight = videoSize.height;
        }
    }

    @Override public void onBandwidthEstimate(EventTime eventTime, int totalLoadTimeMs, long totalBytesLoaded, long bitrateEstimate) {
        if (bitrateEstimate > 0) {
            averageBitrate = bitrateEstimate;
        }
    }

    @Override public void onDownstreamFormatChanged(EventTime eventTime, MediaLoadData mediaLoadData) {
        if (mediaLoadData != null && mediaLoadData.trackFormat != null) {
            Format f = mediaLoadData.trackFormat;
            if (f.bitrate > 0) averageBitrate = f.bitrate;
            if (f.width > 0 && f.height > 0) {
                videoWidth = f.width;
                videoHeight = f.height;
            }
        }
    }

    @Override public void onLoadCompleted(EventTime eventTime, LoadEventInfo loadEventInfo, MediaLoadData mediaLoadData) {
        // Available for future segment timing if needed without extra allocations.
    }
}
