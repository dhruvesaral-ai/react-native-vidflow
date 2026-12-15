import type { LoopRange, RepeatConfig, RepeatMode } from '../types/phase6';
import type { Chapter } from '../playback';

export type LoopValidationResult =
  | { valid: true; range: LoopRange }
  | { valid: false; reason: string };

export function validateLoopRange(
  start: number,
  end: number,
  options?: {
    duration?: number;
    seekableStart?: number;
    seekableEnd?: number;
    isLive?: boolean;
    liveSeekable?: boolean;
    minDuration?: number;
  }
): LoopValidationResult {
  if (options?.isLive && !options.liveSeekable) {
    return { valid: false, reason: 'Loop range is unavailable for non-seekable live streams' };
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { valid: false, reason: 'Loop boundaries must be finite numbers' };
  }
  if (start < 0) {
    return { valid: false, reason: 'Loop start must be >= 0' };
  }
  if (end <= start) {
    return { valid: false, reason: 'Loop end must be greater than loop start' };
  }
  const minDuration = options?.minDuration ?? 0.5;
  if (Number.isFinite(minDuration) && minDuration > 0 && end - start < minDuration) {
    return { valid: false, reason: `Loop range must be at least ${minDuration}s` };
  }

  const seekableStart = options?.seekableStart ?? 0;
  const maxBound =
    options?.seekableEnd !== undefined && options.seekableEnd > 0
      ? options.seekableEnd
      : options?.duration !== undefined && options.duration > 0
      ? options.duration
      : undefined;

  if (start < seekableStart) {
    return { valid: false, reason: 'Loop start is before seekable range' };
  }
  if (maxBound !== undefined && end > maxBound + 0.25) {
    return { valid: false, reason: 'Loop end exceeds seekable duration' };
  }
  return { valid: true, range: { start, end: maxBound !== undefined ? Math.min(end, maxBound) : end } };
}

export function chapterLoopRange(
  chapters: Chapter[],
  chapterIndex: number,
  duration: number
): LoopRange | null {
  if (!chapters.length || chapterIndex < 0 || chapterIndex >= chapters.length || duration <= 0) {
    return null;
  }
  const sorted = [...chapters].sort((a, b) => a.time - b.time);
  const target = sorted[chapterIndex];
  if (!target) return null;
  const next = sorted[chapterIndex + 1];
  const end = next ? next.time : duration;
  return end > target.time ? { start: Math.max(0, target.time), end } : null;
}

export class LoopController {
  mode: RepeatMode = 'off';
  range?: LoopRange;
  iteration = 0;
  maxCount?: number;
  pauseOnComplete = false;
  minDuration = 0.5;
  private lastLoopSeekAt = 0;

  configure(config?: RepeatConfig, duration = 0, chapters: Chapter[] = [], isLive = false, liveSeekable = false) {
    this.iteration = 0;
    this.minDuration = config?.minDuration ?? 0.5;
    this.pauseOnComplete = !!config?.pauseOnComplete;
    this.maxCount =
      typeof config?.count === 'number' && Number.isInteger(config.count) && config.count > 0
        ? config.count
        : undefined;

    const requestedMode = config?.mode ?? 'off';
    if (requestedMode === 'off') {
      this.mode = 'off';
      this.range = undefined;
      return;
    }

    if (requestedMode === 'range') {
      let start = config?.start;
      let end = config?.end;
      if (config?.chapterIndex !== undefined) {
        const ch = chapterLoopRange(chapters, config.chapterIndex, duration);
        if (ch) {
          start = ch.start;
          end = ch.end;
        }
      }
      if (start !== undefined && end !== undefined) {
        const check = validateLoopRange(start, end, {
          duration,
          isLive,
          liveSeekable,
          minDuration: this.minDuration,
        });
        if (check.valid) {
          this.mode = 'range';
          this.range = check.range;
          return;
        }
      }
      this.mode = 'off';
      this.range = undefined;
      return;
    }

    this.mode = requestedMode;
    this.range = undefined;
  }

  /** Returns whether the loop should repeat now ('repeat'), complete ('complete'), or ignore ('ignore'). */
  handleBoundaryReached(now = Date.now()): 'repeat' | 'complete' | 'ignore' {
    if (this.mode === 'off') return 'ignore';
    // Prevent rapid double-triggers while player seeks back to loop start.
    if (now - this.lastLoopSeekAt < 250) return 'ignore';
    this.lastLoopSeekAt = now;

    this.iteration += 1;
    if (this.maxCount !== undefined && this.iteration >= this.maxCount) {
      return 'complete';
    }
    return 'repeat';
  }
}
