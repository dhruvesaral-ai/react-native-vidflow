import type { Source } from '../source';
import type { TokenProvider, TokenRefreshReason, TokenRefreshResult } from '../types/phase6';

export class TokenManager {
  private provider?: TokenProvider;
  private generation = 0;
  private inflight: Promise<TokenRefreshResult | null> | null = null;
  private controller: AbortController | null = null;
  private proactiveTimer: ReturnType<typeof setTimeout> | null = null;

  configure(provider?: TokenProvider) {
    this.cancelAll();
    this.generation += 1;
    this.provider = provider;
  }

  cancelAll() {
    if (this.proactiveTimer) {
      clearTimeout(this.proactiveTimer);
      this.proactiveTimer = null;
    }
    this.controller?.abort();
    this.controller = null;
    this.inflight = null;
  }

  onSourceChanged() {
    this.cancelAll();
    this.generation += 1;
  }

  scheduleProactive(
    expiresAtMs: number | undefined,
    onTrigger: () => void
  ) {
    if (this.proactiveTimer) {
      clearTimeout(this.proactiveTimer);
      this.proactiveTimer = null;
    }
    if (!this.provider || typeof expiresAtMs !== 'number' || !Number.isFinite(expiresAtMs)) return;
    const leadMs = Math.max(5000, (this.provider.refreshBeforeExpirySeconds ?? 120) * 1000);
    const remaining = expiresAtMs - Date.now();
    // Already expired or too short for a useful proactive renewal.
    if (remaining <= 5000) return;
    const delayMs = Math.max(5000, remaining - Math.min(leadMs, remaining / 2));
    if (delayMs > 2147483647) return;
    const gen = this.generation;
    this.proactiveTimer = setTimeout(() => {
      this.proactiveTimer = null;
      if (gen === this.generation) onTrigger();
    }, delayMs);
  }

  async refresh(
    reason: TokenRefreshReason,
    mediaId?: string
  ): Promise<TokenRefreshResult | null> {
    if (!this.provider) return null;
    if (this.inflight) return this.inflight;

    const gen = this.generation;
    const provider = this.provider;
    const timeoutMs = Math.max(1000, provider.timeoutMs ?? 10000);
    const controller = new AbortController();
    this.controller = controller;

    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const task = (async (): Promise<TokenRefreshResult | null> => {
      try {
        const result = await provider.getToken({
          mediaId,
          reason,
          signal: controller.signal,
        });
        // Discard stale results if source changed or player unmounted during async fetch.
        if (gen !== this.generation || controller.signal.aborted) return null;
        return result ?? null;
      } finally {
        clearTimeout(timer);
        if (this.controller === controller) {
          this.controller = null;
          this.inflight = null;
        }
      }
    })();

    if (this.controller === controller) this.inflight = task;
    return task;
  }
}

export function applyTokenRefreshToSource(
  current: Source,
  refreshed: TokenRefreshResult
): Source {
  if (current.type === 'offline') return current;
  const nextUri = refreshed.sourceUri ?? current.uri;
  if (!current.drm) {
    return { ...current, uri: nextUri };
  }
  return {
    ...current,
    uri: nextUri,
    drm: {
      ...current.drm,
      ...(refreshed.token ? { token: refreshed.token } : {}),
      ...(refreshed.licenseUrl ? { licenseUrl: refreshed.licenseUrl } : {}),
      ...(refreshed.certificateUrl ? { certificateUrl: refreshed.certificateUrl } : {}),
      ...(refreshed.contentId ? { contentId: refreshed.contentId } : {}),
    },
  };
}
