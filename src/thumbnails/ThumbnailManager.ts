import type {
  ResolvedThumbnail,
  ThumbnailCue,
  ThumbnailsConfig,
} from '../types/phase6';
import {
  computeSpriteThumbnail,
  findThumbnailCue,
  parseThumbnailVtt,
} from './SpriteParser';
import { ThumbnailCache } from './ThumbnailCache';

export type NativeFrameExtractor = (timeSeconds: number) => Promise<string | null>;

export class ThumbnailManager {
  private config?: ThumbnailsConfig;
  private cues: ThumbnailCue[] = [];
  private cache: ThumbnailCache;
  private isDrm = false;
  private nativeExtractor?: NativeFrameExtractor;
  private vttController?: AbortController;
  private activeRequestController?: AbortController;
  private vttLoadedUri?: string;

  constructor(maxEntries = 120) {
    this.cache = new ThumbnailCache(maxEntries);
  }

  configure(
    config: ThumbnailsConfig | undefined,
    options: { isDrm: boolean; nativeExtractor?: NativeFrameExtractor }
  ) {
    const maxEntries = config?.maxCacheEntries ?? 120;
    const cacheChanged = config?.diskCache !== undefined;
    if (cacheChanged) {
      this.cache = new ThumbnailCache(maxEntries, config?.diskCache);
    }
    this.cancelPending();
    this.cache.invalidateAll();
    this.config = config;
    this.isDrm = options.isDrm;
    this.nativeExtractor = options.nativeExtractor;
    this.cues = [];
    this.vttLoadedUri = undefined;
  }

  cancelPending() {
    this.vttController?.abort();
    this.vttController = undefined;
    this.activeRequestController?.abort();
    this.activeRequestController = undefined;
  }

  dispose() {
    this.cancelPending();
    this.cache.invalidateAll();
    this.cues = [];
  }

  async preload(): Promise<void> {
    const cfg = this.config;
    if (!cfg?.enabled) return;
    if ((cfg.type === 'vtt' || (!cfg.type && cfg.uri?.endsWith('.vtt'))) && cfg.uri) {
      await this.ensureVttLoaded(cfg.uri);
    }
  }

  private async ensureVttLoaded(uri: string): Promise<ThumbnailCue[]> {
    if (this.vttLoadedUri === uri && this.cues.length) return this.cues;
    this.vttController?.abort();
    const controller = new AbortController();
    this.vttController = controller;
    const response = await fetch(uri, { signal: controller.signal });
    if (!response.ok) throw new Error(`Thumbnail VTT HTTP ${response.status}`);
    const text = await response.text();
    if (controller.signal.aborted) return [];
    this.cues = parseThumbnailVtt(text, uri);
    this.vttLoadedUri = uri;
    return this.cues;
  }

  async resolveAt(timeSeconds: number): Promise<ResolvedThumbnail | null> {
    const cfg = this.config;
    if (!cfg?.enabled || !Number.isFinite(timeSeconds) || timeSeconds < 0) return null;

    this.activeRequestController?.abort();
    const controller = new AbortController();
    this.activeRequestController = controller;
    const signal = controller.signal;
    const rounded = Math.round(timeSeconds * 2) / 2;
    const key = `${cfg.type ?? 'auto'}:${cfg.uri ?? ''}:${rounded}`;

    // Never persist DRM-protected thumbnails if consumer disabled caching.
    const persistCache = cfg.cache !== false && !this.isDrm;
    const load = async (): Promise<ResolvedThumbnail | null> => {
      if (signal.aborted) return null;

      if (cfg.provider) {
        return cfg.provider.getThumbnail(timeSeconds, signal);
      }
      if (cfg.type === 'resolver' && cfg.getThumbnail) {
        return cfg.getThumbnail(timeSeconds, signal);
      }
      if (cfg.type === 'sprite' && cfg.sprite) {
        return computeSpriteThumbnail(cfg.sprite, timeSeconds);
      }
      if ((cfg.type === 'urls' || cfg.urls) && cfg.urls?.length) {
        let best = cfg.urls[0];
        for (const entry of cfg.urls) {
          if (entry.time <= timeSeconds) best = entry;
          else break;
        }
        return best ? { uri: best.uri } : null;
      }
      if ((cfg.type === 'local' || cfg.uri) && cfg.type !== 'vtt' && !cfg.uri?.endsWith('.vtt')) {
        return cfg.uri ? { uri: cfg.uri } : null;
      }
      if (cfg.type === 'vtt' || cfg.uri?.endsWith('.vtt')) {
        if (!cfg.uri) return null;
        const cues = await this.ensureVttLoaded(cfg.uri);
        if (signal.aborted) return null;
        const cue = findThumbnailCue(cues, timeSeconds);
        return cue ? { uri: cue.uri, sprite: cue.sprite } : null;
      }
      if (cfg.type === 'native') {
        if (this.isDrm || !this.nativeExtractor) return null;
        const uri = await this.nativeExtractor(timeSeconds);
        return uri ? { uri } : null;
      }
      return null;
    };

    if (cfg.cache === false) {
      return load();
    }
    return this.cache.resolve(key, load, persistCache);
  }
}
