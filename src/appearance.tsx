// Hallmark 2 · custom cinematic · app · system type · chapter rail · sample footage only in previews
// Critique: an opaque toolbar competes with video. Fade the edges and reserve blue for playback and selection.
import React from 'react';
import Svg, { Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';

export const palette = {
  background: '#000000',
  text: '#FFFFFF',
  secondary: '#A1A1AA',
  accent: '#3B82F6',
  panel: '#15171D',
  veil: 'rgba(0,0,0,0.44)',
  chip: 'rgba(0,0,0,0.68)',
  track: 'rgba(255,255,255,0.24)',
  buffer: 'rgba(255,255,255,0.52)',
  press: 'rgba(255,255,255,0.15)',
  clear: 'transparent',
  fontFamily: undefined as string | undefined,
  fontSize: 15,
  radius: 16,
  stroke: 2,
};
export type PlayerTheme = typeof palette;
const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  play: 'M6 3.8Q6 2.7 7 3.3L21 11.2Q22.3 12 21 12.8L7 20.7Q6 21.3 6 20.2Z',
  pause: 'M5 4h5v16H5zM14 4h5v16h-5z',
  replay: 'M3 10a9 9 0 1 1 1.5 7M3 4v6h6',
  rewind: 'M9 6H3V1M3 6a10 10 0 1 1-1 10',
  forward: 'M15 6h6V1m0 5a10 10 0 1 0 1 10',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  unlock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0M12 15v2',
  pip: 'M21 9V4H3v16h6m3-8h9v8h-9z',
  settings:
    'M10 2h4l.7 2.3 2 .9 2.3-.9 2 3.5-1.7 1.8v4.8l1.7 1.8-2 3.5-2.3-.9-2 .9L14 22h-4l-.7-2.3-2-.9-2.3.9-2-3.5 1.7-1.8V9.6L3 7.8l2-3.5 2.3.9 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  expand: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  shrink: 'M8 4v5H3m18 0h-5V4M3 15h5v5m8 0v-5h5',
  fit: 'M2 5h20v14H2zM6 9h12v6H6z',
  speed: 'M3 18a10 10 0 1 1 18 0M12 15l5-6M4 13h1m7-9v2m-6 1 1 1',
  quality: 'M2 5h20v14H2zM6 9v6m4-6v6m-4-3h4m4-3v6h1a3 3 0 0 0 0-6z',
  subtitles: 'M2 5h20v14H2zM6 12h3m3 0h6M6 15h7m3 0h2',
  audio: 'M4 18v-6a8 8 0 0 1 16 0v6M4 14h4v6H5l-1-2m16-4h-4v6h3l1-2',
  gestures:
    'M8 12V5a1.6 1.6 0 0 1 3.2 0v6-8a1.6 1.6 0 0 1 3.2 0v8-5a1.6 1.6 0 0 1 3.2 0v6-3a1.6 1.6 0 0 1 3.2 0v6q0 7-7 7H12q-3 0-5-3l-4-6q0-3 3-1l2 2z',
  check: 'M4 12l5 5L20 6',
  next: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14M19 5 5 19',
  brightness:
    'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  chapters: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  network: 'M2 8q3-3 6-3m5 0q6 0 9 3M5 12q3-3 7-3m5 1 2 2M9 16q3-3 6 0M12 20h.1M3 3l18 18',
  shield: 'M12 2l8 4v6c0 5.2-3.4 9.6-8 11-4.6-1.4-8-5.8-8-11V6l8-4zm0 6v5m0 3.5h.01',
  prevTrack: 'M6 5v14M18 6l-9 6 9 6z',
  nextTrack: 'M18 5v14M6 6l9 6-9 6z',
  cast: 'M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6M2 20h.01',
  loop: 'M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  playlist: 'M3 6h13M3 12h13M3 18h9m8-6v8m-3-3 3 3 3-3',
};
export type IconName = keyof typeof paths;
export type IconRenderer = (name: IconName, size: number, color: string) => React.ReactNode;
export function Icon({
  name,
  size = 22,
  t,
  color = t.text,
  render,
}: {
  name: IconName;
  size?: number;
  t: PlayerTheme;
  color?: string;
  render?: IconRenderer;
}) {
  const fill = name === 'play' || name === 'pause';
  return (
    <>
      {render?.(name, size, color) ?? (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d={paths[name]}
            fill={fill ? color : 'none'}
            stroke={color}
            strokeWidth={fill ? 0 : (t.stroke * 24) / size}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}
    </>
  );
}

export function Shade({ t }: { t: PlayerTheme }) {
  const id = 'vf' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          {[0.76, 0.13, 0.07, 0.15, 0.88].map((opacity, i) => (
            <Stop key={i} offset={i / 4} stopColor={t.background} stopOpacity={opacity} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={'url(#' + id + ')'} />
    </Svg>
  );
}
