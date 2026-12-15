import type { WatchRange } from '../types/phase6';
import { addWatchRange, restoreWatchRanges, totalUniqueWatched } from './WatchedRanges';

export type MonotonicClock = () => number;

const defaultClock: MonotonicClock = () => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof perf?.now === 'function' ? perf.now() : Date.now();
};

export class WatchTimeTracker {
  private readonly clock: MonotonicClock;
  private readonly tolerance: number;
  private countBackgroundAudio: boolean;

  private activePlaying = false;
  private inBackgroundAudio = false;
  private speed = 1;
  private lastWallMs: number | null = null;
  private lastMediaPos: number | null = null;

  private actualWatchSec = 0;
  private contentWatchSec = 0;
  private maxPosition = 0;
  private ranges: WatchRange[] = [];

  constructor(options?: {
    clock?: MonotonicClock;
    toleranceSeconds?: number;
    countBackgroundAudio?: boolean;
  }) {
    this.clock = options?.clock ?? defaultClock;
    this.tolerance = options?.toleranceSeconds ?? 0.35;
    this.countBackgroundAudio = options?.countBackgroundAudio !== false;
  }

  setCountBackgroundAudio(enabled: boolean) {
    if (this.countBackgroundAudio === enabled) return;
    if (this.activePlaying) this.flush();
    this.countBackgroundAudio = enabled;
  }

  setBackgroundAudioActive(active: boolean) {
    if (this.inBackgroundAudio === active) return;
    if (this.activePlaying) this.flush();
    this.inBackgroundAudio = active;
  }

  restore(ranges: WatchRange[], maxPosition = 0) {
    this.ranges = restoreWatchRanges(ranges);
    const unique = totalUniqueWatched(this.ranges);
    this.contentWatchSec = Math.max(this.contentWatchSec, unique);
    this.maxPosition = Math.max(this.maxPosition, maxPosition, ...this.ranges.map((r) => r.end));
  }

  reset() {
    this.activePlaying = false;
    this.lastWallMs = null;
    this.lastMediaPos = null;
    this.actualWatchSec = 0;
    this.contentWatchSec = 0;
    this.maxPosition = 0;
    this.ranges = [];
  }

  setSpeed(rate: number) {
    if (!Number.isFinite(rate) || rate <= 0) return;
    if (this.activePlaying) this.flush();
    this.speed = rate;
  }

  /** Called on seek or explicit discontinuity so skipped segments never count as watched. */
  onSeek(newPosition: number) {
    if (this.activePlaying) {
      this.lastWallMs = this.clock();
    }
    this.lastMediaPos = Number.isFinite(newPosition) && newPosition >= 0 ? newPosition : null;
  }

  /** Called when playback state transitions (playing vs paused/buffering/ended/error). */
  onStateChange(playing: boolean, currentPosition: number) {
    if (this.activePlaying) {
      this.flush(currentPosition);
    }
    this.activePlaying = playing;
    if (playing) {
      this.lastWallMs = this.clock();
      this.lastMediaPos = Number.isFinite(currentPosition) && currentPosition >= 0 ? currentPosition : 0;
      if (this.lastMediaPos > this.maxPosition) this.maxPosition = this.lastMediaPos;
    } else {
      this.lastWallMs = null;
      this.lastMediaPos = null;
    }
  }

  /** Called on periodic playback progress updates while playing. */
  onProgress(currentPosition: number) {
    if (!this.activePlaying || !Number.isFinite(currentPosition) || currentPosition < 0) return;
    this.flush(currentPosition);
  }

  private flush(currentPosition?: number) {
    if (!this.activePlaying || this.lastWallMs === null) return;
    const now = this.clock();
    const wallDeltaSec = Math.max(0, (now - this.lastWallMs) / 1000);
    this.lastWallMs = now;

    if (this.inBackgroundAudio && !this.countBackgroundAudio) {
      if (currentPosition !== undefined && Number.isFinite(currentPosition) && currentPosition >= 0) {
        this.lastMediaPos = currentPosition;
      }
      return;
    }

    if (wallDeltaSec <= 0) return;

    const prevPos = this.lastMediaPos;
    if (
      prevPos !== null &&
      currentPosition !== undefined &&
      Number.isFinite(currentPosition) &&
      currentPosition >= 0
    ) {
      const mediaDelta = currentPosition - prevPos;
      const expectedMaxDelta = Math.max(1.5, wallDeltaSec * this.speed + this.tolerance);
      // Detect unannounced seek / jump (forward or backward) without counting the jumped gap.
      if (mediaDelta < -this.tolerance || mediaDelta > expectedMaxDelta) {
        this.lastMediaPos = currentPosition;
        return;
      }

      this.actualWatchSec += wallDeltaSec;
      const effectiveContent = Math.max(0, mediaDelta > 0 ? mediaDelta : wallDeltaSec * this.speed);
      this.contentWatchSec += effectiveContent;
      const segmentEnd = Math.max(prevPos, prevPos + effectiveContent);
      if (segmentEnd > prevPos) {
        this.ranges = addWatchRange(this.ranges, prevPos, segmentEnd, this.tolerance);
        if (segmentEnd > this.maxPosition) this.maxPosition = segmentEnd;
      }
      this.lastMediaPos = currentPosition;
    } else {
      this.actualWatchSec += wallDeltaSec;
      const deltaContent = wallDeltaSec * this.speed;
      this.contentWatchSec += deltaContent;
      if (prevPos !== null) {
        const end = prevPos + deltaContent;
        this.ranges = addWatchRange(this.ranges, prevPos, end, this.tolerance);
        this.lastMediaPos = end;
        if (end > this.maxPosition) this.maxPosition = end;
      }
    }
  }

  getMetrics(duration: number, isLive = false) {
    const uniqueWatchTime = totalUniqueWatched(this.ranges);
    const contentWatchTime = Math.max(this.contentWatchSec, uniqueWatchTime);
    const rewatchedTime = Math.max(0, contentWatchTime - uniqueWatchTime);
    const completionPercentage =
      isLive || !Number.isFinite(duration) || duration <= 0
        ? 0
        : Math.max(0, Math.min(100, (uniqueWatchTime / duration) * 100));

    return {
      watchTime: this.actualWatchSec,
      contentWatchTime,
      uniqueWatchTime,
      rewatchedTime,
      completionPercentage,
      maxPositionReached: this.maxPosition,
      watchedRanges: this.ranges.map((r) => ({ ...r })),
    };
  }
}
