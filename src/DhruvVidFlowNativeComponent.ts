import type {ViewProps, HostComponent} from 'react-native';
import type {Double, DirectEventHandler} from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';

interface NativeProps extends ViewProps {
  configuration: string;
  preferences: string;
  lifecycle: string;
  security: string;
  pipRequest: string;
  onLifecycle?: DirectEventHandler<Readonly<{event: string; value: string}>>;
  onSecurity?: DirectEventHandler<Readonly<{event: string; value: string}>>;
  paused: boolean;
  speed: Double;
  controls: boolean;
  seekRequest: string;
  onPlayback?: DirectEventHandler<Readonly<{state: string; position: Double; duration: Double; buffered: Double; tracks: string; error: string}>>;
}
export default codegenNativeComponent<NativeProps>('DhruvVidFlow') as HostComponent<NativeProps>;
