import type { Playback } from '../playback';

export type SeekSession = {
  sourceId: string;
  observed: string;
  request: string;
  pending?: number;
  settled: string;
  expired?: boolean;
};

// A controller's seekRequest persists across source changes. Only replay it
// when its sequence actually changed in the same render as the new source.
export function nextSeek(previous: SeekSession | undefined, sourceId: string, raw: string): SeekSession {
  const same = previous?.sourceId === sourceId;
  if (same && previous.observed === raw) return previous;
  const settled = same ? previous.settled : '';
  const target = Number(raw.split(':')[1]);
  if (!raw || previous?.observed === raw || !Number.isFinite(target) || target < 0) {
    return {sourceId, observed: raw, request: '', settled};
  }
  return {sourceId, observed: raw, request: sourceId + ':' + raw, pending: target, settled};
}

export type SeekSample = {sourceId: string; settledSeekId: string; state: string};

export function reconcileSeek(session: SeekSession, sample: SeekSample): SeekSession | null {
  if (sample.sourceId !== session.sourceId) return null;
  const id = session.observed.split(':')[0];
  if (session.expired && sample.settledSeekId === id) {
    return {...session, expired: false, settled: id};
  }
  if (session.pending !== undefined) {
    if (sample.settledSeekId === id) return {...session, pending: undefined, settled: id};
    // Keep receiving buffer and actual position samples, without releasing the UI.
    return sample.settledSeekId === session.settled && sample.state !== 'ended' && sample.state !== 'error' ? session : null;
  }
  return sample.settledSeekId === session.settled ? session : null;
}

export function expireSeek(session: SeekSession, request: string): SeekSession {
  if (request !== session.request || session.pending === undefined) return session;
  return {...session, pending: undefined, expired: true};
}

export function seekBounds(event: Playback) {
  const live = event.live;
  if (!live?.isLive) return {start: 0, end: Math.max(0, event.duration || 0)};
  const start = Math.max(0, live.seekableStart);
  return {start, end: Math.max(start, live.seekableEnd)};
}

export function seekPosition(x: number, width: number, bounds: {start: number; end: number}) {
  const fraction = Math.max(0, Math.min(1, x / Math.max(1, width)));
  return bounds.start + fraction * (bounds.end - bounds.start);
}

export function displayPosition(actual: number, drag?: number, pending?: number) {
  return drag ?? pending ?? actual;
}
