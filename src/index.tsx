import React, {useMemo, useState} from 'react';
import {Platform, type StyleProp, type ViewStyle} from 'react-native';
import NativePlayer from './DhruvVidFlowNativeComponent';
import {configuration, type Source} from './source';
export type {Source};
export type Playback = {state:string; position:number; duration:number; error:string};

export function useVidFlowPlayer() {
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [seekRequest, seek] = useState('');
  return useMemo(() => ({
    paused, speed, seekRequest,
    play: () => setPaused(false),
    pause: () => setPaused(true),
    setSpeed: (rate:number) => {
      if (!Number.isFinite(rate) || rate < 0.25 || rate > 3) throw RangeError('Speed outside 0.25–3');
      setSpeed(rate);
    },
    seekTo: (seconds:number) => {
      if (!Number.isFinite(seconds) || seconds < 0) throw RangeError('Invalid seek position');
      seek(old => String(Number(old.split(':')[0]) + 1) + ':' + seconds);
    },
  }), [paused,speed,seekRequest]);
}
type Props = {
  source: Source;
  player: ReturnType<typeof useVidFlowPlayer>;
  controls?: boolean;
  style?: StyleProp<ViewStyle>;
  onPlayback?: (event:Playback) => void;
};
export function VidFlowPlayer({source,player,controls=false,style,onPlayback}:Props) {
  return <NativePlayer style={style} configuration={configuration(source,Platform.OS)}
    paused={player.paused} speed={player.speed} controls={controls}
    seekRequest={player.seekRequest} onPlayback={e=>onPlayback?.(e.nativeEvent)} />;
}

export {configuration as validateSource} from "./source";
export * from './downloads';
