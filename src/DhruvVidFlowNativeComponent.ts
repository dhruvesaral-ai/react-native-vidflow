import type {ViewProps, HostComponent} from 'react-native';
import type {Double, DirectEventHandler} from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';

interface NativeProps extends ViewProps {
  configuration: string;
  preferences: string;
  lifecycle: string;
  security: string;
  bufferConfig: string;
  repeatConfig: string;
  preloadConfiguration: string;
  pipRequest: string;
  commandRequest: string;
  onLifecycle?: DirectEventHandler<Readonly<{event: string; value: string}>>;
  onSecurity?: DirectEventHandler<Readonly<{event: string; value: string}>>;
  onTracks?: DirectEventHandler<Readonly<{tracks: string}>>;
  onPhase6?: DirectEventHandler<Readonly<{event: string; value: string}>>;
  paused: boolean;
  speed: Double;
  controls: boolean;
  seekRequest: string;
  onPlayback?: DirectEventHandler<
    Readonly<{
      state: string;
      position: Double;
      duration: Double;
      buffered: Double;
      tracks: string;
      error: string;
      isLive: boolean;
      seekableStart: Double;
      seekableEnd: Double;
      liveLatencyMs: Double;
      bitrate: Double;
      droppedFrames: Double;
      videoWidth: Double;
      videoHeight: Double;
      startupLatencyMs: Double;
      httpStatus: Double;
      sourceId: string;
      settledSeekId: string;
    }>
  >;
}
export default codegenNativeComponent<NativeProps>('DhruvVidFlow') as HostComponent<NativeProps>;
