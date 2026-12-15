import { useCallback, useEffect, useRef, useState } from 'react';
import { ProgressManager } from '../playback/ProgressManager';
import type { ProgressStorage, WatchProgress } from '../types/phase6';

export function useVidFlowProgress(
  mediaId: string,
  options?: {
    accountId?: string;
    storage?: ProgressStorage;
    remoteStorage?: ProgressStorage;
    contentRevision?: string;
  }
) {
  const manager = useRef(new ProgressManager()).current;
  const [progress, setProgress] = useState<WatchProgress | null>(null);
  const [error, setError] = useState<unknown>(undefined);

  const refresh = useCallback(async () => {
    if (!mediaId) {
      setProgress(null);
      return null;
    }
    try {
      const record = await manager.load({
        mediaId,
        accountId: options?.accountId,
        storage: options?.storage,
        remoteStorage: options?.remoteStorage,
        contentRevision: options?.contentRevision,
      });
      setProgress(record);
      setError(undefined);
      return record;
    } catch (err) {
      setError(err);
      return null;
    }
  }, [mediaId, options?.accountId, options?.storage, options?.remoteStorage, options?.contentRevision, manager]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const clearProgress = useCallback(async () => {
    await manager.clear({
      mediaId,
      accountId: options?.accountId,
      storage: options?.storage,
      remoteStorage: options?.remoteStorage,
    });
    setProgress(null);
  }, [mediaId, options?.accountId, options?.storage, options?.remoteStorage, manager]);

  return {
    progress,
    completed: !!progress?.completed,
    lastPosition: progress?.position ?? 0,
    error,
    refresh,
    clearProgress,
  };
}
