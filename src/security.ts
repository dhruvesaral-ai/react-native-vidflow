import type React from 'react';
import type { OnlineSource, Source } from './source';

export type SecurityAction = 'pause' | 'obscure' | 'none';

export type SecurityViolationType =
  | 'screenshot'
  | 'screen_recording'
  | 'external_display'
  | 'airplay'
  | 'drm_output_protection'
  | 'license_expired';

export type LicenseStatus = 'valid' | 'expiring' | 'expired' | 'unknown' | 'clear';

export type ScreenCaptureEvent = {
  captured: boolean;
  platform: string;
};

export type ScreenshotEvent = {
  timestamp: number;
  platform: string;
};

export type ExternalDisplayEvent = {
  connected: boolean;
  type: 'external' | 'airplay' | 'unknown';
  platform: string;
};

export type SecurityViolationEvent = {
  type: SecurityViolationType;
  message: string;
  action: SecurityAction;
  active: boolean;
};

export type LicenseEvent = {
  videoId?: string;
  remainingSeconds: number | null;
  status: LicenseStatus;
  timestamp: number;
};

export type SecurityFallbackInfo = {
  reason: SecurityViolationType;
  message: string;
  canRetry: boolean;
  retry: () => void;
};

export type SecurityConfig = {
  preventScreenshots?: boolean;
  preventScreenRecording?: boolean;
  protectAppSwitcher?: boolean;
  allowExternalDisplay?: boolean;
  allowAirPlay?: boolean;
  captureAction?: SecurityAction;
  messages?: Partial<Record<SecurityViolationType, string>>;
  renderFallback?: (info: SecurityFallbackInfo) => React.ReactNode;
};

export type LicenseRenewalContext = {
  reason: 'expiring' | 'expired';
  videoId?: string;
};

export type LicenseOptions = {
  expirationWarningSeconds?: number;
  /** Optional epoch timestamp in milliseconds when the current playback license expires. */
  expiresAt?: number;
  /** Consumer-controlled callback returning fresh credentials or updated source when renewal is needed. */
  onRenewLicense?: (
    context: LicenseRenewalContext
  ) => Promise<Source | OnlineSource['drm'] | void> | Source | OnlineSource['drm'] | void;
};

export type SecurityProps = {
  security?: SecurityConfig;
  licenseOptions?: LicenseOptions;
  onScreenCaptureChange?: (event: ScreenCaptureEvent) => void;
  onScreenshotDetected?: (event: ScreenshotEvent) => void;
  onExternalDisplayChange?: (event: ExternalDisplayEvent) => void;
  onSecurityViolation?: (event: SecurityViolationEvent) => void;
  onLicenseExpired?: (event: LicenseEvent) => void;
  onLicenseExpiring?: (event: LicenseEvent) => void;
  onLicenseRenewed?: (event: LicenseEvent) => void;
};

export type ResolvedSecurityPolicy = {
  preventScreenshots: boolean;
  preventScreenRecording: boolean;
  protectAppSwitcher: boolean;
  allowExternalDisplay: boolean;
  allowAirPlay: boolean;
  captureAction: SecurityAction;
  expirationWarningSeconds: number;
};

export type SecurityRuntimeState = {
  screenCaptured: boolean;
  externalDisplayConnected: boolean;
  airPlayActive: boolean;
  drmOutputViolation: boolean;
  licenseExpired: boolean;
};

export const idleSecurityState: SecurityRuntimeState = {
  screenCaptured: false,
  externalDisplayConnected: false,
  airPlayActive: false,
  drmOutputViolation: false,
  licenseExpired: false,
};

const defaultMessages: Record<SecurityViolationType, string> = {
  screenshot: 'Screenshots are restricted for this video.',
  screen_recording: 'Playback is restricted while screen recording is active.',
  external_display: 'Playback is not allowed on external displays.',
  airplay: 'AirPlay playback is restricted for this video.',
  drm_output_protection: 'Playback blocked due to display output protection requirements.',
  license_expired: 'Your license for this video has expired.',
};

export function resolveSecurityPolicy(
  security?: SecurityConfig,
  licenseOptions?: LicenseOptions
): ResolvedSecurityPolicy {
  const action: SecurityAction =
    security?.captureAction === 'obscure' || security?.captureAction === 'none'
      ? security.captureAction
      : 'pause';
  const warning = licenseOptions?.expirationWarningSeconds;
  return {
    preventScreenshots: !!security?.preventScreenshots,
    preventScreenRecording: !!security?.preventScreenRecording,
    protectAppSwitcher: !!security?.protectAppSwitcher,
    allowExternalDisplay: security?.allowExternalDisplay !== false,
    allowAirPlay: security?.allowAirPlay !== false,
    captureAction: action,
    expirationWarningSeconds:
      typeof warning === 'number' && Number.isFinite(warning) && warning > 0
        ? Math.floor(warning)
        : 0,
  };
}

export function violationMessage(
  type: SecurityViolationType,
  custom?: Partial<Record<SecurityViolationType, string>>
): string {
  const override = custom?.[type];
  return override && override.trim() ? override : defaultMessages[type];
}

export type SecurityBlock =
  | { blocked: false; shouldPause: false; shouldObscure: false }
  | {
      blocked: true;
      shouldPause: boolean;
      shouldObscure: boolean;
      reason: SecurityViolationType;
      message: string;
    };

export function evaluateSecurityBlock(
  policy: ResolvedSecurityPolicy,
  state: SecurityRuntimeState,
  customMessages?: Partial<Record<SecurityViolationType, string>>
): SecurityBlock {
  const block = (reason: SecurityViolationType, forcePause = false): SecurityBlock => ({
    blocked: true,
    shouldPause: forcePause || policy.captureAction === 'pause',
    shouldObscure: true,
    reason,
    message: violationMessage(reason, customMessages),
  });

  if (state.licenseExpired) return block('license_expired', true);
  if (state.drmOutputViolation) return block('drm_output_protection', true);
  if (policy.preventScreenRecording && state.screenCaptured && policy.captureAction !== 'none') {
    return block('screen_recording');
  }
  if (!policy.allowExternalDisplay && state.externalDisplayConnected && policy.captureAction !== 'none') {
    return block('external_display');
  }
  if (!policy.allowAirPlay && state.airPlayActive && policy.captureAction !== 'none') {
    return block('airplay');
  }
  return { blocked: false, shouldPause: false, shouldObscure: false };
}

export function classifyLicenseState(
  remainingSeconds: number | null,
  warningSeconds = 300
): Exclude<LicenseStatus, 'clear'> {
  if (remainingSeconds === null || !Number.isFinite(remainingSeconds) || remainingSeconds < 0) {
    return 'unknown';
  }
  if (remainingSeconds <= 0) return 'expired';
  if (warningSeconds > 0 && remainingSeconds <= warningSeconds) return 'expiring';
  return 'valid';
}

export function createRenewalGuard(cooldownMs = 10000) {
  let inflight: Promise<boolean> | null = null;
  let lastAttemptAt = 0;
  let generation = 0;

  return {
    isPending: () => inflight !== null,
    reset: () => {
      generation++;
      inflight = null;
      lastAttemptAt = 0;
    },
    run: async (task: (isCurrent: () => boolean) => Promise<boolean>, force = false): Promise<boolean> => {
      if (inflight) return inflight;
      const now = Date.now();
      if (!force && lastAttemptAt > 0 && now - lastAttemptAt < cooldownMs) {
        return false;
      }
      lastAttemptAt = now;
      const ticket = generation;
      const current = () => ticket === generation;
      inflight = task(current).then((result) => current() && result).finally(() => {
        if (current()) inflight = null;
      });
      return inflight;
    },
  };
}
