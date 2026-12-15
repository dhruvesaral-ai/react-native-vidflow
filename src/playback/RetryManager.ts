import type { RetryPolicyConfig, VidFlowError, VidFlowErrorCategory } from '../types/phase6';

export function classifyNativeError(
  rawCode: string,
  platform: 'android' | 'ios',
  options?: { httpStatus?: number; mediaId?: string; retryCount?: number }
): VidFlowError {
  const code = (rawCode || 'UNKNOWN').trim();
  const upper = code.toUpperCase();
  const httpStatus = options?.httpStatus;

  let category: VidFlowErrorCategory = 'UNKNOWN';
  let message = 'Playback failed.';
  let recoverable = false;

  if (upper.includes('LICENSE_EXPIRED') || upper.includes('EXPIRED')) {
    category = 'LICENSE_EXPIRED';
    message = 'DRM license has expired.';
  } else if (upper.includes('AUTH') || httpStatus === 401 || httpStatus === 403) {
    category = 'AUTHENTICATION';
    message = 'Playback authorization failed.';
  } else if (upper.includes('SECURITY') || upper.includes('OUTPUT_PROTECTION')) {
    category = 'SECURITY_POLICY';
    message = 'Playback blocked by content security policy.';
  } else if (upper.includes('DRM') || upper.includes('KEY') || upper.includes('NOT_AUTHORIZED')) {
    category = 'DRM';
    message = 'DRM license or protection error.';
  } else if (upper.includes('OFFLINE')) {
    category = 'OFFLINE_CONTENT';
    message = 'Offline media is unavailable or incomplete.';
  } else if (upper.includes('TIMEOUT')) {
    category = 'TIMEOUT';
    message = 'Playback request timed out.';
    recoverable = true;
  } else if (upper.includes('NETWORK') || upper.includes('IO_NETWORK') || upper.includes('CONNECTION')) {
    category = 'NETWORK';
    message = 'Network connection lost.';
    recoverable = true;
  } else if (upper.includes('HTTP') || (httpStatus !== undefined && httpStatus >= 500)) {
    category = 'HTTP';
    message = 'Media server error.';
    recoverable = httpStatus === undefined || httpStatus >= 500 || httpStatus === 408 || httpStatus === 429;
  } else if (upper.includes('MANIFEST') || upper.includes('PARSING_MANIFEST')) {
    category = 'MANIFEST';
    message = 'Unable to parse stream manifest.';
    recoverable = true;
  } else if (upper.includes('DECODER') || upper.includes('RENDERER')) {
    category = 'DECODER';
    message = 'Video decoder error.';
  } else if (upper.includes('UNSUPPORTED') || upper.includes('FORMAT')) {
    category = 'UNSUPPORTED_FORMAT';
    message = 'Unsupported media format.';
  } else if (upper.includes('PERMISSION')) {
    category = 'PERMISSION';
    message = 'Permission denied.';
  } else if (upper.includes('STORAGE') || upper.includes('FILE')) {
    category = 'STORAGE';
    message = 'Storage read error.';
  } else if (upper.includes('INVALID_SOURCE') || upper.includes('SOURCE')) {
    category = 'SOURCE';
    message = 'Invalid or unavailable media source.';
  }

  return {
    code,
    category,
    message,
    recoverable,
    platform,
    nativeCode: code,
    httpStatus,
    retryCount: options?.retryCount,
    mediaId: options?.mediaId,
  };
}

export function computeBackoffDelay(
  attempt: number,
  options?: Pick<RetryPolicyConfig, 'initialDelayMs' | 'maxDelayMs' | 'backoffMultiplier' | 'jitter'>,
  rng: () => number = Math.random
): number {
  const initial = Math.max(100, options?.initialDelayMs ?? 1000);
  const maxDelay = Math.max(initial, options?.maxDelayMs ?? 15000);
  const mult = Math.max(1, options?.backoffMultiplier ?? 2);
  const exp = Math.min(maxDelay, initial * Math.pow(mult, Math.max(0, attempt - 1)));
  if (options?.jitter === false) return Math.round(exp);
  const factor = 0.75 + rng() * 0.5;
  return Math.round(Math.min(maxDelay, exp * factor));
}

export class RetryCoordinator {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private active = false;

  get retryCount() {
    return this.attempts;
  }

  get isScheduled() {
    return this.timer !== null;
  }

  cancel() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.active = false;
  }

  reset() {
    this.cancel();
    this.attempts = 0;
  }

  shouldSchedule(error: VidFlowError, policy?: RetryPolicyConfig): boolean {
    if (!policy?.enabled) return false;
    if (this.active || this.timer !== null) return false;
    const maxRetries = Math.max(0, policy.maxRetries ?? 3);
    if (this.attempts >= maxRetries) return false;
    if (policy.adapter?.shouldRetry) {
      return policy.adapter.shouldRetry(error);
    }
    return error.recoverable;
  }

  schedule(
    policy: RetryPolicyConfig,
    onExecute: (attempt: number) => void
  ): { attempt: number; delayMs: number } | null {
    if (this.timer !== null || this.active) return null;
    this.attempts += 1;
    const attempt = this.attempts;
    const delayMs = computeBackoffDelay(attempt, policy);
    this.active = true;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.active = false;
      onExecute(attempt);
    }, delayMs);
    return { attempt, delayMs };
  }
}
