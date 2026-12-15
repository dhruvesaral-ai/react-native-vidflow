import type {
  AnalyticsConfig,
  AnalyticsSnapshot,
  PlaybackStats,
  VidFlowAnalyticsEvent,
} from '../types/phase6';
import { EventQueue, redactValue } from './EventQueue';
import { MilestoneTracker } from './Milestones';
import { WatchTimeTracker, type MonotonicClock } from './WatchTimeTracker';

let sessionCounter = 0;
function nextSessionId() {
  sessionCounter += 1;
  return `vfs_${Date.now().toString(36)}_${sessionCounter}`;
}

export class AnalyticsEngine {
  private readonly clock: MonotonicClock;
  private config: AnalyticsConfig = { enabled: false };
  private platform: 'android' | 'ios';
  private sessionId = nextSessionId();
  private seq = 0;

  private tracker: WatchTimeTracker;
  private milestones = new MilestoneTracker();
  private queue: EventQueue;

  private position = 0;
  private duration = 0;
  private speed = 1;
  private isLive = false;

  private playCount = 0;
  private pauseCount = 0;
  private seekCount = 0;
  private replayCount = 0;
  private errorCount = 0;
  private retryCount = 0;

  private startupStartedAt: number | null = null;
  private firstFrameRecorded = false;
  private initialBufferingMs = 0;
  private bufferingStartedAt: number | null = null;
  private bufferingDurationMs = 0;
  private rebufferCount = 0;
  private startupLatencyMs: number | null = null;
  private timeToFirstFrameMs: number | null = null;

  private bitrateSamples: number[] = [];
  private currentWidth: number | null = null;
  private currentHeight: number | null = null;
  private droppedFrames: number | null = null;

  constructor(platform: 'android' | 'ios', clock?: MonotonicClock) {
    this.platform = platform;
    this.clock =
      clock ??
      (() => {
        const perf = (globalThis as { performance?: { now?: () => number } }).performance;
        return typeof perf?.now === 'function' ? perf.now() : Date.now();
      });
    this.tracker = new WatchTimeTracker({ clock: this.clock });
    this.queue = new EventQueue();
  }

  configure(config: AnalyticsConfig | undefined) {
    this.config = config ?? { enabled: false };
    this.tracker.setCountBackgroundAudio(this.config.countBackgroundAudio !== false);
    if (this.config.milestones) {
      this.milestones = new MilestoneTracker(this.config.milestones);
    }
    this.queue = new EventQueue({
      maxQueueSize: this.config.maxQueueSize,
      batchSize: this.config.batchSize,
      adapter: this.config.adapter,
      onEvent: this.config.onEvent,
    });
  }

  get enabled() {
    return !!this.config.enabled;
  }

  startSession(mediaId: string, sourceType: string) {
    this.reset(mediaId);
    this.startupStartedAt = this.clock();
    this.emit('session_start', { sourceType, offline: sourceType === 'offline' });
  }

  restoreWatchedRanges(ranges: AnalyticsSnapshot['watchedRanges']) {
    const recent = this.tracker.getMetrics(this.duration, this.isLive).watchedRanges;
    this.tracker.restore([...ranges, ...recent]);
  }

  endSession() {
    if (!this.enabled) return;
    this.tracker.onStateChange(false, this.position);
    this.closeBuffering();
    this.emit('session_end', { ...this.getSnapshot() });
    void this.queue.flush();
  }

  reset(mediaId = this.config.mediaId ?? 'unknown') {
    this.sessionId = nextSessionId();
    this.seq = 0;
    this.tracker.reset();
    this.milestones.reset();
    this.position = 0;
    this.duration = 0;
    this.speed = 1;
    this.isLive = false;
    this.playCount = 0;
    this.pauseCount = 0;
    this.seekCount = 0;
    this.replayCount = 0;
    this.errorCount = 0;
    this.retryCount = 0;
    this.startupStartedAt = null;
    this.firstFrameRecorded = false;
    this.initialBufferingMs = 0;
    this.bufferingStartedAt = null;
    this.bufferingDurationMs = 0;
    this.rebufferCount = 0;
    this.startupLatencyMs = null;
    this.timeToFirstFrameMs = null;
    this.bitrateSamples = [];
    this.currentWidth = null;
    this.currentHeight = null;
    this.droppedFrames = null;
    this.config = { ...this.config, mediaId };
  }

  onPlay(position: number) {
    this.position = position;
    this.playCount += 1;
    this.tracker.onStateChange(true, position);
    this.emit('play');
  }

  onPause(position: number) {
    this.position = position;
    this.pauseCount += 1;
    this.tracker.onStateChange(false, position);
    this.emit('pause');
  }

  onSeek(from: number, to: number) {
    this.seekCount += 1;
    this.position = to;
    this.tracker.onSeek(to);
    this.emit('seek', { from, to });
  }

  onReplay() {
    this.replayCount += 1;
    this.emit('replay');
  }

  onSpeedChange(speed: number) {
    this.speed = speed;
    this.tracker.setSpeed(speed);
    this.emit('speed_change', { speed });
  }

  onBufferingStart(position: number) {
    this.position = position;
    this.tracker.onStateChange(false, position);
    if (this.bufferingStartedAt === null) {
      this.bufferingStartedAt = this.clock();
      if (this.firstFrameRecorded) {
        this.rebufferCount += 1;
        this.emit('rebuffer_start');
      }
    }
  }

  onReadyOrPlaying(playing: boolean, position: number, duration: number, isLive = false) {
    this.position = position;
    this.duration = duration;
    this.isLive = isLive;

    if (!this.firstFrameRecorded && this.startupStartedAt !== null) {
      const elapsed = Math.max(0, this.clock() - this.startupStartedAt);
      this.startupLatencyMs = elapsed;
      this.timeToFirstFrameMs = elapsed;
      this.firstFrameRecorded = true;
      this.emit('startup', { startupLatencyMs: elapsed });
    }
    this.closeBuffering();
    this.tracker.onStateChange(playing, position);
  }

  onProgress(position: number, duration: number, isLive = false) {
    this.position = position;
    this.duration = duration;
    this.isLive = isLive;
    this.tracker.onProgress(position);

    if (!this.enabled) return;
    const metrics = this.tracker.getMetrics(duration, isLive);
    for (const m of this.milestones.evaluate(metrics.completionPercentage, isLive)) {
      this.emit('milestone', { milestone: m });
    }
  }

  onEnded(position: number, duration: number) {
    this.position = position;
    this.duration = duration;
    this.tracker.onStateChange(false, position);
    this.closeBuffering();
    this.emit('complete', { ...this.getSnapshot() });
  }

  onNativeStats(stats: {
    averageBitrate?: number | null;
    currentWidth?: number | null;
    currentHeight?: number | null;
    droppedFrames?: number | null;
    startupLatencyMs?: number | null;
  }) {
    if (typeof stats.averageBitrate === 'number' && stats.averageBitrate > 0) {
      this.bitrateSamples.push(stats.averageBitrate);
      if (this.bitrateSamples.length > 60) this.bitrateSamples.shift();
    }
    if (typeof stats.currentWidth === 'number') this.currentWidth = stats.currentWidth;
    if (typeof stats.currentHeight === 'number') this.currentHeight = stats.currentHeight;
    if (typeof stats.droppedFrames === 'number') this.droppedFrames = stats.droppedFrames;
    if (typeof stats.startupLatencyMs === 'number' && this.startupLatencyMs === null) {
      this.startupLatencyMs = stats.startupLatencyMs;
      this.timeToFirstFrameMs = stats.startupLatencyMs;
    }
  }

  onError(code: string, category: string) {
    this.errorCount += 1;
    this.tracker.onStateChange(false, this.position);
    this.emit('error', { code, category });
  }

  onRetry(attempt: number) {
    this.retryCount += 1;
    this.emit('retry', { attempt });
  }

  trackCustom(type: string, data?: Record<string, unknown>) {
    this.emit(type, data);
  }

  setBackgroundAudioActive(active: boolean) {
    this.tracker.setBackgroundAudioActive(active);
  }

  private closeBuffering() {
    if (this.bufferingStartedAt === null) return;
    const delta = Math.max(0, this.clock() - this.bufferingStartedAt);
    this.bufferingStartedAt = null;
    if (!this.firstFrameRecorded) {
      this.initialBufferingMs += delta;
    } else {
      this.bufferingDurationMs += delta;
      this.emit('rebuffer_end', { durationMs: delta });
    }
  }

  private emit(type: string, data?: Record<string, unknown>) {
    if (!this.enabled) return;
    this.seq += 1;
    const event: VidFlowAnalyticsEvent = {
      id: `${this.sessionId}:${this.seq}`,
      sessionId: this.sessionId,
      mediaId: this.config.mediaId ?? 'unknown',
      type,
      timestamp: Date.now(),
      position: this.position,
      duration: this.duration,
      playbackSpeed: this.speed,
      platform: this.platform,
      metadata: redactValue(this.config.metadata, this.config.redactKeys),
      data: redactValue(data, this.config.redactKeys),
    };
    this.queue.enqueue(event);
  }

  getPlaybackStats(): PlaybackStats {
    const metrics = this.tracker.getMetrics(this.duration, this.isLive);
    const avgBitrate = this.bitrateSamples.length
      ? Math.round(this.bitrateSamples.reduce((a, b) => a + b, 0) / this.bitrateSamples.length)
      : null;
    const watchMs = metrics.watchTime * 1000;
    const rebufferRatio =
      watchMs + this.bufferingDurationMs > 0
        ? this.bufferingDurationMs / (watchMs + this.bufferingDurationMs)
        : 0;
    return {
      startupLatencyMs: this.startupLatencyMs,
      timeToFirstFrameMs: this.timeToFirstFrameMs,
      initialBufferingMs: this.initialBufferingMs,
      bufferingDurationMs: this.bufferingDurationMs,
      rebufferCount: this.rebufferCount,
      rebufferRatio,
      averageBitrate: avgBitrate,
      currentWidth: this.currentWidth,
      currentHeight: this.currentHeight,
      droppedFrames: this.droppedFrames,
    };
  }

  getSnapshot(): AnalyticsSnapshot {
    const metrics = this.tracker.getMetrics(this.duration, this.isLive);
    return {
      sessionId: this.sessionId,
      mediaId: this.config.mediaId ?? 'unknown',
      ...metrics,
      stats: this.getPlaybackStats(),
      playCount: this.playCount,
      pauseCount: this.pauseCount,
      seekCount: this.seekCount,
      replayCount: this.replayCount,
      errorCount: this.errorCount,
      retryCount: this.retryCount,
    };
  }

  async flush() {
    await this.queue.flush();
  }

  clearOnLogout() {
    this.queue.clear();
    this.reset();
  }
}
