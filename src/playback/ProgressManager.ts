import type {
  ConflictStrategy,
  ProgressStorage,
  ResumePlaybackConfig,
  WatchProgress,
  WatchRange,
} from '../types/phase6';

export function progressStorageKey(mediaId: string, accountId?: string): string {
  const cleanMedia = mediaId.trim();
  const cleanAccount = accountId?.trim();
  return cleanAccount ? `${cleanAccount}::${cleanMedia}` : cleanMedia;
}

export function createMemoryProgressStorage(): ProgressStorage {
  const store = new Map<string, WatchProgress>();
  return {
    async get(key) {
      const hit = store.get(key);
      return hit ? { ...hit } : null;
    },
    async set(key, value) {
      store.set(key, { ...value });
    },
    async remove(key) {
      store.delete(key);
    },
    async listKeys(prefix = '') {
      const keys: string[] = [];
      for (const k of store.keys()) {
        if (!prefix || k.startsWith(prefix)) keys.push(k);
      }
      return keys;
    },
  };
}

export const defaultProgressStorage = createMemoryProgressStorage();

export function resolveProgressConflict(
  local: WatchProgress,
  remote: WatchProgress,
  strategy: ConflictStrategy = 'latest'
): WatchProgress {
  if (typeof strategy === 'function') return strategy(local, remote);
  if (strategy === 'local') return local;
  if (strategy === 'remote') return remote;
  if (strategy === 'maxPosition') {
    return remote.position > local.position ? remote : local;
  }
  return remote.updatedAt > local.updatedAt ? remote : local;
}

export function validateWatchProgress(
  record: WatchProgress | null | undefined,
  options?: { contentRevision?: string; duration?: number }
): WatchProgress | null {
  if (!record || typeof record !== 'object') return null;
  if (
    !record.mediaId ||
    !Number.isFinite(record.position) ||
    record.position < 0 ||
    !Number.isFinite(record.duration) ||
    record.duration < 0
  ) {
    return null;
  }
  if (
    options?.contentRevision &&
    record.contentRevision &&
    options.contentRevision !== record.contentRevision
  ) {
    return null;
  }
  const effectiveDuration =
    options?.duration && options.duration > 0 ? options.duration : record.duration;
  const clampedPos =
    effectiveDuration > 0 ? Math.min(record.position, effectiveDuration) : record.position;
  return {
    ...record,
    position: clampedPos,
    duration: effectiveDuration,
  };
}

export function isResumableProgress(
  record: WatchProgress | null,
  minimumPosition = 15,
  completionThreshold = 0.95
): boolean {
  if (!record || record.completed) return false;
  if (record.position < minimumPosition) return false;
  if (record.duration > 0 && record.position / record.duration >= completionThreshold) {
    return false;
  }
  return true;
}

export class ProgressManager {
  private writeGeneration = new Map<string, number>();
  private lastSavedAt = 0;

  async load(config: ResumePlaybackConfig, duration?: number): Promise<WatchProgress | null> {
    if (!config.mediaId) return null;
    const key = progressStorageKey(config.mediaId, config.accountId);
    const localAdapter = config.storage ?? defaultProgressStorage;

    const [localRaw, remoteRaw] = await Promise.all([
      localAdapter.get(key),
      config.remoteStorage ? config.remoteStorage.get(key) : Promise.resolve(null),
    ]);

    const local = validateWatchProgress(localRaw, {
      contentRevision: config.contentRevision,
      duration,
    });
    const remote = validateWatchProgress(remoteRaw, {
      contentRevision: config.contentRevision,
      duration,
    });

    if (local && remote) {
      return resolveProgressConflict(local, remote, config.conflictResolution);
    }
    return local ?? remote ?? null;
  }

  shouldAutoSave(intervalSeconds = 10, now = Date.now()): boolean {
    const intervalMs = Math.max(1, intervalSeconds) * 1000;
    return now - this.lastSavedAt >= intervalMs;
  }

  // Bind storage and identity at mount, before the next source replaces the props.
  sessionSaver(config?: ResumePlaybackConfig) {
    const owner = config?.enabled ? { ...config } : null;
    return async (position: number, duration: number, ranges: WatchRange[]) =>
      owner && position > 0 ? this.save(owner, position, duration, ranges) : null;
  }

  async save(
    config: ResumePlaybackConfig,
    position: number,
    duration: number,
    watchedRanges?: WatchRange[]
  ): Promise<WatchProgress | null> {
    if (!config.mediaId || !Number.isFinite(position) || position < 0) return null;
    const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
    const completionThreshold = config.completionThreshold ?? 0.95;
    const percentage = safeDuration > 0 ? Math.min(1, Math.max(0, position / safeDuration)) : 0;
    const completed = safeDuration > 0 && percentage >= completionThreshold;

    const record: WatchProgress = {
      mediaId: config.mediaId,
      ...(config.accountId ? { accountId: config.accountId } : {}),
      position: safeDuration > 0 ? Math.min(position, safeDuration) : position,
      duration: safeDuration,
      percentage,
      completed,
      updatedAt: Date.now(),
      ...(config.contentRevision ? { contentRevision: config.contentRevision } : {}),
      ...(watchedRanges?.length ? { watchedRanges } : {}),
    };

    const key = progressStorageKey(config.mediaId, config.accountId);
    const ticket = (this.writeGeneration.get(key) ?? 0) + 1;
    this.writeGeneration.set(key, ticket);
    this.lastSavedAt = record.updatedAt;

    const localAdapter = config.storage ?? defaultProgressStorage;
    // Guard against out-of-order concurrent writes overwriting newer state.
    if (this.writeGeneration.get(key) !== ticket) return null;
    await localAdapter.set(key, record);
    if (config.remoteStorage && this.writeGeneration.get(key) === ticket) {
      await config.remoteStorage.set(key, record);
    }
    return record;
  }

  async clear(config: Pick<ResumePlaybackConfig, 'mediaId' | 'accountId' | 'storage' | 'remoteStorage'>) {
    const key = progressStorageKey(config.mediaId, config.accountId);
    this.writeGeneration.set(key, (this.writeGeneration.get(key) ?? 0) + 1);
    const localAdapter = config.storage ?? defaultProgressStorage;
    await localAdapter.remove(key);
    if (config.remoteStorage) {
      await config.remoteStorage.remove(key);
    }
  }

  async clearUser(accountId: string, storage: ProgressStorage = defaultProgressStorage) {
    if (!accountId || !storage.listKeys) return;
    const prefix = `${accountId.trim()}::`;
    const keys = await storage.listKeys(prefix);
    await Promise.all(keys.map((k) => storage.remove(k)));
  }
}
