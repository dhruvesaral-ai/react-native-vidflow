import React, { useMemo, useState } from 'react';
import { palette } from './appearance';
import { Overlay, type ControlConfig } from './Overlay';
import { defaults, idle, type Playback } from './playback';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { View, StyleSheet, Platform, type StyleProp, type ViewStyle } from 'react-native';
import NativePlayer from './DhruvVidFlowNativeComponent';
import { configuration, type Source } from './source';
export type { Source };
export type { Playback, Chapter, Tracks } from './playback';
export type { IconName, IconRenderer, PlayerTheme } from './appearance';
export type { ControlConfig } from './Overlay';

export function useVidFlowPlayer() {
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [seekRequest, seek] = useState('');
  return useMemo(
    () => ({
      paused,
      speed,
      seekRequest,
      play: () => setPaused(false),
      pause: () => setPaused(true),
      setSpeed: (rate: number) => {
        if (!Number.isFinite(rate) || rate < 0.25 || rate > 3)
          throw RangeError('Speed outside 0.25–3');
        setSpeed(rate);
      },
      seekTo: (seconds: number) => {
        if (!Number.isFinite(seconds) || seconds < 0) throw RangeError('Invalid seek position');
        seek((old) => String(Number(old.split(':')[0]) + 1) + ':' + seconds);
      },
    }),
    [paused, speed, seekRequest]
  );
}
export type PlayerProps = ControlConfig & {
  source: Source;
  player: ReturnType<typeof useVidFlowPlayer>;
  controls?: boolean | 'native';
  style?: StyleProp<ViewStyle>;
  onPlayback?: (event: Playback) => void;
};
export function VidFlowPlayer(props: PlayerProps) {
  const config = configuration(props.source, Platform.OS);
  return <Session {...props} config={config} />;
}
function Session({
  player,
  controls = false,
  style,
  onPlayback,
  config,
  source,
  ...ui
}: PlayerProps & { config: string }) {
  const [event, report] = useState<Playback>(idle);
  const [options, set] = useState(defaults);
  const [revision, bump] = useState(0);
  const [size, resize] = useState({ width: 0, height: 0 });
  const insets = React.useContext(SafeAreaInsetsContext);
  React.useEffect(() => {
    report(idle);
    set(defaults);
  }, [config]);
  const retry = () => {
    report(idle);
    bump((v) => v + 1);
    player.play();
  };
  const prefs = JSON.stringify(options);
  return (
    <View
      style={[
        { backgroundColor: ui.theme?.background ?? palette.background, overflow: 'hidden' },
        !ui.fullscreen &&
          StyleSheet.flatten(style)?.height === undefined && { aspectRatio: 16 / 9 },
        style,
      ]}
      onLayout={({ nativeEvent: { layout } }) =>
        resize({ width: layout.width, height: layout.height })
      }
    >
      <NativePlayer
        key={revision}
        style={StyleSheet.absoluteFill}
        configuration={config}
        preferences={prefs}
        paused={player.paused}
        speed={player.speed}
        controls={controls === 'native'}
        seekRequest={player.seekRequest}
        onPlayback={({ nativeEvent: n }) => {
          const next: Playback = {
            state: n.state,
            position: n.position,
            duration: n.duration,
            error: n.error,
            buffered: n.buffered,
            tracks: n.tracks ? JSON.parse(n.tracks) : undefined,
          };
          report(next);
          onPlayback?.(next);
        }}
      />
      {options.brightness < 1 && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.background, opacity: (1 - options.brightness) * 0.92 },
          ]}
        />
      )}
      {controls === true && size.width > 0 && (
        <Overlay
          {...ui}
          {...size}
          insets={ui.insets ?? insets ?? undefined}
          player={player}
          event={event}
          options={options}
          update={(patch) => set((v) => ({ ...v, ...patch }))}
          retry={retry}
        />
      )}
    </View>
  );
}

export { configuration as validateSource } from './source';
export * from './downloads';
