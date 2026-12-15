import type { ResolvedThumbnail, ThumbnailCacheAdapter } from '../types/phase6';

export class ThumbnailCache {
  private readonly maxEntries: number;
  private readonly memory = new Map<string, ResolvedThumbnail>();
  private readonly inflight = new Map<string, Promise<ResolvedThumbnail | null>>();
  private readonly disk?: ThumbnailCacheAdapter;
  private generation = 0;

  constructor(maxEntries = 120, disk?: ThumbnailCacheAdapter) {
    this.maxEntries = Math.max(1, maxEntries);
    this.disk = disk;
  }

  get currentGeneration() {
    return this.generation;
  }

  invalidateAll() {
    this.generation += 1;
    this.memory.clear();
    this.inflight.clear();
  }

  getSync(key: string): ResolvedThumbnail | undefined {
    const hit = this.memory.get(key);
    if (!hit) return undefined;
    // Refresh LRU order
    this.memory.delete(key);
    this.memory.set(key, hit);
    return hit;
  }

  setSync(key: string, value: ResolvedThumbnail, expectedGeneration = this.generation) {
    if (expectedGeneration !== this.generation) return;
    if (this.memory.has(key)) {
      this.memory.delete(key);
    } else if (this.memory.size >= this.maxEntries) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
    this.memory.set(key, value);
  }

  async resolve(
    key: string,
    loader: () => Promise<ResolvedThumbnail | null>,
    persistDisk = true
  ): Promise<ResolvedThumbnail | null> {
    const syncHit = this.getSync(key);
    if (syncHit) return syncHit;

    const existing = this.inflight.get(key);
    if (existing) return existing;

    const gen = this.generation;
    const task = (async () => {
      try {
        if (persistDisk && this.disk) {
          const diskHit = await this.disk.get(key).catch(() => null);
          if (diskHit && gen === this.generation) {
            this.setSync(key, diskHit, gen);
            return diskHit;
          }
        }
        const loaded = await loader();
        if (!loaded || gen !== this.generation) return null;
        this.setSync(key, loaded, gen);
        if (persistDisk && this.disk) {
          await this.disk.set(key, loaded).catch(() => {});
        }
        return loaded;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, task);
    return task;
  }
}
