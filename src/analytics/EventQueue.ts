import type { AnalyticsAdapter, VidFlowAnalyticsEvent } from '../types/phase6';

const DEFAULT_REDACT_KEYS = new Set([
  'token',
  'authorization',
  'password',
  'secret',
  'cookie',
  'license',
  'licenseurl',
  'certificateurl',
  'signature',
  'sig',
]);

export function redactValue(
  input: unknown,
  extraRedactKeys: string[] = []
): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const keys = new Set(DEFAULT_REDACT_KEYS);
  for (const k of extraRedactKeys) keys.add(k.toLowerCase());

  const visit = (val: unknown, depth = 0): unknown => {
    if (depth > 4 || val === null || val === undefined) return val;
    if (typeof val === 'string') {
      // Strip sensitive query parameters if a URL-like string is present in custom metadata.
      return val.replace(/([?&](?:token|sig|signature|auth|key)=)[^&]+/gi, '$1[REDACTED]');
    }
    if (Array.isArray(val)) return val.map((item) => visit(item, depth + 1));
    if (typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (keys.has(k.toLowerCase())) {
          out[k] = '[REDACTED]';
        } else {
          out[k] = visit(v, depth + 1);
        }
      }
      return out;
    }
    return val;
  };

  return visit(input) as Record<string, unknown>;
}

export class EventQueue {
  private readonly maxQueueSize: number;
  private readonly batchSize: number;
  private queue: VidFlowAnalyticsEvent[] = [];
  private flushing = false;
  private seenIds = new Set<string>();
  private adapter?: AnalyticsAdapter;
  private onEvent?: (event: VidFlowAnalyticsEvent) => void | Promise<void>;

  constructor(options?: {
    maxQueueSize?: number;
    batchSize?: number;
    adapter?: AnalyticsAdapter;
    onEvent?: (event: VidFlowAnalyticsEvent) => void | Promise<void>;
  }) {
    this.maxQueueSize = Math.max(10, options?.maxQueueSize ?? 200);
    this.batchSize = Math.max(1, options?.batchSize ?? 1);
    this.adapter = options?.adapter;
    this.onEvent = options?.onEvent;
  }

  configure(options: {
    adapter?: AnalyticsAdapter;
    onEvent?: (event: VidFlowAnalyticsEvent) => void | Promise<void>;
  }) {
    this.adapter = options.adapter;
    this.onEvent = options.onEvent;
  }

  size() {
    return this.queue.length;
  }

  clear() {
    this.queue = [];
    this.seenIds.clear();
  }

  enqueue(event: VidFlowAnalyticsEvent) {
    if (this.seenIds.has(event.id)) return;
    this.seenIds.add(event.id);
    if (this.seenIds.size > this.maxQueueSize * 2) {
      const oldest = this.seenIds.values().next().value;
      if (oldest !== undefined) this.seenIds.delete(oldest);
    }

    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
    }
    this.queue.push(event);
    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.flushing || !this.queue.length) return;
    if (!this.adapter && !this.onEvent) return;
    this.flushing = true;
    try {
      while (this.queue.length) {
        const chunk = this.queue.slice(0, this.batchSize);
        if (this.adapter?.flush) {
          await this.adapter.flush(chunk);
        } else {
          for (const ev of chunk) {
            if (this.adapter) await this.adapter.track(ev);
            if (this.onEvent) await this.onEvent(ev);
          }
          if (this.adapter && this.onEvent && this.adapter.flush) {
            for (const ev of chunk) await this.onEvent(ev);
          }
        }
        if (this.adapter?.flush && this.onEvent) {
          for (const ev of chunk) await this.onEvent(ev);
        }
        this.queue.splice(0, chunk.length);
      }
    } catch {
      // Keep unsent events in bounded queue for next retry flush.
    } finally {
      this.flushing = false;
    }
  }
}
