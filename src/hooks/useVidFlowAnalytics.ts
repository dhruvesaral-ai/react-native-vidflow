import { useEffect, useState } from 'react';
import type { AnalyticsSnapshot } from '../types/phase6';
import type { VidFlowPlayerController } from './useVidFlowPlayer';

const emptySnapshot: AnalyticsSnapshot = {
  sessionId: '',
  mediaId: '',
  watchTime: 0,
  contentWatchTime: 0,
  uniqueWatchTime: 0,
  rewatchedTime: 0,
  completionPercentage: 0,
  maxPositionReached: 0,
  watchedRanges: [],
  stats: {
    startupLatencyMs: null,
    timeToFirstFrameMs: null,
    initialBufferingMs: 0,
    bufferingDurationMs: 0,
    rebufferCount: 0,
    rebufferRatio: 0,
    averageBitrate: null,
    currentWidth: null,
    currentHeight: null,
    droppedFrames: null,
  },
  playCount: 0,
  pauseCount: 0,
  seekCount: 0,
  replayCount: 0,
  errorCount: 0,
  retryCount: 0,
};

export function useVidFlowAnalytics(player: VidFlowPlayerController, pollMs = 1000) {
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot>(
    () => player.getAnalyticsSnapshot() ?? emptySnapshot
  );

  useEffect(() => {
    const read = () => {
      const next = player.getAnalyticsSnapshot();
      if (next) setSnapshot(next);
    };
    read();
    const timer = setInterval(read, Math.max(250, pollMs));
    return () => clearInterval(timer);
  }, [player, pollMs]);

  return {
    snapshot,
    watchTime: snapshot.watchTime,
    contentWatchTime: snapshot.contentWatchTime,
    uniqueWatchTime: snapshot.uniqueWatchTime,
    rewatchedTime: snapshot.rewatchedTime,
    completionPercentage: snapshot.completionPercentage,
    maxPositionReached: snapshot.maxPositionReached,
    watchedRanges: snapshot.watchedRanges,
    bufferingDuration: snapshot.stats.bufferingDurationMs / 1000,
    rebufferCount: snapshot.stats.rebufferCount,
    averageBitrate: snapshot.stats.averageBitrate,
    droppedFrames: snapshot.stats.droppedFrames,
    sessionId: snapshot.sessionId,
  };
}
