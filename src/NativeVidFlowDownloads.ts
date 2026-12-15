import {TurboModuleRegistry, type TurboModule} from 'react-native';

export interface Spec extends TurboModule {
  execute(command: string, payload: string): Promise<string>;
}

export default TurboModuleRegistry.get<Spec>('VidFlowDownloads');
