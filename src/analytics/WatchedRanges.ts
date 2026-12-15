import type { WatchRange } from '../types/phase6';

const MAX_STORED_RANGES = 500;

export function mergeWatchRanges(ranges: WatchRange[], tolerance = 0.25): WatchRange[] {
  const valid = ranges
    .filter(
      (r) =>
        r &&
        Number.isFinite(r.start) &&
        Number.isFinite(r.end) &&
        r.start >= 0 &&
        r.end > r.start
    )
    .map((r) => ({ start: r.start, end: r.end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (!valid.length) return [];

  const merged: WatchRange[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.start <= prev.end + tolerance) {
      if (curr.end > prev.end) prev.end = curr.end;
    } else {
      merged.push(curr);
    }
  }

  // Bound memory if a user creates hundreds of tiny disjoint fragments.
  while (merged.length > MAX_STORED_RANGES) {
    let minGapIdx = 0;
    let minGap = Infinity;
    for (let i = 0; i < merged.length - 1; i++) {
      const gap = merged[i + 1].start - merged[i].end;
      if (gap < minGap) {
        minGap = gap;
        minGapIdx = i;
      }
    }
    merged[minGapIdx] = {
      start: merged[minGapIdx].start,
      end: Math.max(merged[minGapIdx].end, merged[minGapIdx + 1].end),
    };
    merged.splice(minGapIdx + 1, 1);
  }

  return merged;
}

export function addWatchRange(
  ranges: WatchRange[],
  start: number,
  end: number,
  tolerance = 0.25
): WatchRange[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    return ranges;
  }
  return mergeWatchRanges([...ranges, { start, end }], tolerance);
}

export function totalUniqueWatched(ranges: WatchRange[]): number {
  let sum = 0;
  for (const r of ranges) {
    if (Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start) {
      sum += r.end - r.start;
    }
  }
  return sum;
}

export function completionFromRanges(
  ranges: WatchRange[],
  duration: number,
  isLive = false
): number {
  if (isLive || !Number.isFinite(duration) || duration <= 0) return 0;
  const unique = totalUniqueWatched(ranges);
  return Math.max(0, Math.min(100, (unique / duration) * 100));
}

export function restoreWatchRanges(raw: unknown): WatchRange[] {
  if (!Array.isArray(raw)) return [];
  return mergeWatchRanges(
    raw.filter(
      (item): item is WatchRange =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as WatchRange).start === 'number' &&
        typeof (item as WatchRange).end === 'number'
    )
  );
}
