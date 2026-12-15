import type {
  BufferConfig,
  BufferProfile,
  NetworkPolicyConfig,
  NetworkState,
} from '../types/phase6';

export function resolveNetworkTarget(
  network: NetworkState,
  policy: NetworkPolicyConfig | undefined,
  manualQuality: number
): { maxHeight: number; maxBitrate: number; minHeight: number; shouldPause: boolean } {
  if (!policy?.enabled) {
    return {
      maxHeight: manualQuality > 0 ? manualQuality : 0,
      maxBitrate: 0,
      minHeight: 0,
      shouldPause: false,
    };
  }

  if (policy.respectManualSelection !== false && manualQuality > 0) {
    return {
      maxHeight: manualQuality,
      maxBitrate: policy.maxBitrate && policy.maxBitrate > 0 ? policy.maxBitrate : 0,
      minHeight: policy.minHeight && policy.minHeight > 0 ? policy.minHeight : 0,
      shouldPause: !!policy.pauseOnCellular && network.type === 'cellular',
    };
  }

  const adapterHeight = policy.adapter?.selectMaxHeight?.(network, policy);
  let maxHeight = adapterHeight ?? 0;

  if (!maxHeight) {
    if (policy.dataSaver) {
      maxHeight = policy.cellularMaxHeight ?? 480;
    } else if (network.type === 'cellular' || network.metered) {
      maxHeight = policy.cellularMaxHeight ?? 480;
    } else if (network.type === 'wifi' || network.type === 'ethernet') {
      maxHeight = policy.wifiMaxHeight ?? 0;
    } else {
      maxHeight = policy.preferredStartHeight ?? 0;
    }
  }

  const maxBitrate = policy.maxBitrate && policy.maxBitrate > 0 ? policy.maxBitrate : 0;
  const minHeight = policy.minHeight && policy.minHeight > 0 ? policy.minHeight : 0;

  return {
    maxHeight: Math.max(0, Math.floor(maxHeight)),
    maxBitrate: Math.max(0, Math.floor(maxBitrate)),
    minHeight: Math.max(0, Math.floor(minHeight)),
    shouldPause: !!policy.pauseOnCellular && network.type === 'cellular',
  };
}

export type ResolvedBufferConfig = {
  profile: BufferProfile;
  minBufferMs: number;
  maxBufferMs: number;
  bufferForPlaybackMs: number;
  bufferForPlaybackAfterRebufferMs: number;
  backBufferMs: number;
  preferredForwardBufferSeconds: number;
  automaticallyWaitsToMinimizeStalling: boolean;
};

const BUFFER_PROFILES: Record<Exclude<BufferProfile, 'custom'>, Omit<ResolvedBufferConfig, 'profile'>> = {
  balanced: {
    minBufferMs: 15000,
    maxBufferMs: 50000,
    bufferForPlaybackMs: 2500,
    bufferForPlaybackAfterRebufferMs: 5000,
    backBufferMs: 10000,
    preferredForwardBufferSeconds: 0,
    automaticallyWaitsToMinimizeStalling: true,
  },
  'low-latency': {
    minBufferMs: 4000,
    maxBufferMs: 12000,
    bufferForPlaybackMs: 1000,
    bufferForPlaybackAfterRebufferMs: 2000,
    backBufferMs: 2000,
    preferredForwardBufferSeconds: 5,
    automaticallyWaitsToMinimizeStalling: false,
  },
  'data-saving': {
    minBufferMs: 8000,
    maxBufferMs: 20000,
    bufferForPlaybackMs: 2000,
    bufferForPlaybackAfterRebufferMs: 4000,
    backBufferMs: 0,
    preferredForwardBufferSeconds: 15,
    automaticallyWaitsToMinimizeStalling: true,
  },
  'high-stability': {
    minBufferMs: 25000,
    maxBufferMs: 90000,
    bufferForPlaybackMs: 4000,
    bufferForPlaybackAfterRebufferMs: 8000,
    backBufferMs: 20000,
    preferredForwardBufferSeconds: 45,
    automaticallyWaitsToMinimizeStalling: true,
  },
};

export function resolveBufferConfig(config?: BufferConfig): ResolvedBufferConfig {
  const profile: BufferProfile = config?.profile ?? 'balanced';
  const base =
    profile === 'custom' ? BUFFER_PROFILES.balanced : BUFFER_PROFILES[profile] ?? BUFFER_PROFILES.balanced;

  const bufferForPlaybackMs = Math.max(
    250,
    Math.floor(config?.bufferForPlaybackMs ?? base.bufferForPlaybackMs)
  );
  const bufferForPlaybackAfterRebufferMs = Math.max(
    bufferForPlaybackMs,
    Math.floor(config?.bufferForPlaybackAfterRebufferMs ?? base.bufferForPlaybackAfterRebufferMs)
  );
  const minBufferMs = Math.max(
    bufferForPlaybackAfterRebufferMs,
    Math.floor(config?.minBufferMs ?? base.minBufferMs)
  );
  const maxBufferMs = Math.max(minBufferMs, Math.floor(config?.maxBufferMs ?? base.maxBufferMs));
  const backBufferMs = Math.max(0, Math.floor(config?.backBufferMs ?? base.backBufferMs));
  const preferredForwardBufferSeconds = Math.max(
    0,
    Number(config?.preferredForwardBufferSeconds ?? base.preferredForwardBufferSeconds) || 0
  );

  return {
    profile,
    minBufferMs,
    maxBufferMs,
    bufferForPlaybackMs,
    bufferForPlaybackAfterRebufferMs,
    backBufferMs,
    preferredForwardBufferSeconds,
    automaticallyWaitsToMinimizeStalling:
      config?.automaticallyWaitsToMinimizeStalling ?? base.automaticallyWaitsToMinimizeStalling,
  };
}
