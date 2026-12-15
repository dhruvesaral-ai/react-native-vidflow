export type Chapter = { time: number; title: string };
export type Track = {
  id: string;
  label: string;
  language?: string;
  codec?: string;
  bitrate?: number;
  channelCount?: number;
  sampleRate?: number;
  selected?: boolean;
  isDefault?: boolean;
  role?: string;
};
export type Tracks = { heights: number[]; audio: Track[]; subtitles: Track[] };
export type Playback = {
  state: string;
  position: number;
  duration: number;
  error: string;
  buffered?: number;
  tracks?: Tracks;
  live?: {
    isLive: boolean;
    seekableStart: number;
    seekableEnd: number;
    latencyMs: number | null;
    atLiveEdge: boolean;
  };
  stats?: {
    startupLatencyMs: number | null;
    averageBitrate: number | null;
    currentWidth: number | null;
    currentHeight: number | null;
    droppedFrames: number | null;
  };
};
export const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0));
export function clock(value: number) {
  const seconds = Math.floor(Math.max(0, Number.isFinite(value) ? value : 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  const minutes = Math.floor(seconds / 60);
  return (
    (minutes >= 60 ? Math.floor(minutes / 60) + ':' : '') +
    pad(minutes % 60) +
    ':' +
    pad(seconds % 60)
  );
}
export function chaptersFor(items: Chapter[], duration: number) {
  return items
    .filter((c) => c.time >= 0 && c.time < duration && c.title.trim())
    .sort((a, b) => a.time - b.time)
    .filter((c, i, a) => !i || c.time !== a[i - 1].time);
}
export function resolutions(heights: number[]) {
  return [...new Set(heights.filter((h) => Number.isInteger(h) && h > 0))].sort((a, b) => b - a);
}
export const defaults = {
  volume: 1,
  brightness: 1,
  fit: 'fit',
  quality: 0,
  audio: 'auto',
  subtitles: 'off',
};
export type Options = typeof defaults;
export const idle: Playback = { state: 'loading', position: 0, duration: 0, error: '' };
