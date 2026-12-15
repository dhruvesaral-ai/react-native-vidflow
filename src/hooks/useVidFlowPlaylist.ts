import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PlaylistController, type PlaylistRepeatMode } from '../playback/PlaylistManager';
import type { PlaylistConfig, PlaylistItem } from '../types/phase6';

export function useVidFlowPlaylist(config: PlaylistConfig) {
  const controllerRef = useRef(
    new PlaylistController({
      items: config.items,
      initialIndex: config.initialIndex,
      repeatMode: config.repeatMode,
      shuffle: config.shuffle,
    })
  );

  const [version, bump] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoplay = config.autoplay !== false;
  const countdownSeconds = Math.max(0, Math.floor(config.autoplayCountdown ?? 5));

  const sync = useCallback(() => bump((v) => v + 1), []);

  const cancelAutoplay = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown((prev) => {
      if (prev !== null) {
        const nextIdx = controllerRef.current.peekNextIndex();
        const nextItem = nextIdx !== null ? controllerRef.current.items[nextIdx] : undefined;
        config.onAutoplayCancel?.(nextItem);
      }
      return null;
    });
  }, [config.onAutoplayCancel]);

  useEffect(() => () => cancelAutoplay(), [cancelAutoplay]);

  const emitChange = useCallback(() => {
    const ctrl = controllerRef.current;
    config.onPlaylistChange?.([...ctrl.items], ctrl.currentIndex);
    config.onMediaItemChange?.(ctrl.currentItem, ctrl.currentIndex);
    sync();
  }, [config.onPlaylistChange, config.onMediaItemChange, sync]);

  const next = useCallback((): PlaylistItem | undefined => {
    cancelAutoplay();
    const ctrl = controllerRef.current;
    const idx = ctrl.next();
    if (idx === null) {
      config.onPlaylistComplete?.();
      return undefined;
    }
    const item = ctrl.items[idx];
    config.onNextMediaItem?.(item, idx);
    emitChange();
    return item;
  }, [cancelAutoplay, config.onPlaylistComplete, config.onNextMediaItem, emitChange]);

  const previous = useCallback((): PlaylistItem | undefined => {
    cancelAutoplay();
    const ctrl = controllerRef.current;
    const idx = ctrl.previous();
    if (idx === null) return undefined;
    const item = ctrl.items[idx];
    config.onPreviousMediaItem?.(item, idx);
    emitChange();
    return item;
  }, [cancelAutoplay, config.onPreviousMediaItem, emitChange]);

  const playAt = useCallback(
    (index: number): boolean => {
      cancelAutoplay();
      const ok = controllerRef.current.playAt(index);
      if (ok) emitChange();
      return ok;
    },
    [cancelAutoplay, emitChange]
  );

  const add = useCallback(
    (item: PlaylistItem, index?: number) => {
      controllerRef.current.add(item, index);
      emitChange();
    },
    [emitChange]
  );

  const remove = useCallback(
    (itemId: string): boolean => {
      const ok = controllerRef.current.remove(itemId);
      if (ok) emitChange();
      return ok;
    },
    [emitChange]
  );

  const replace = useCallback(
    (itemId: string, nextItem: PlaylistItem): boolean => {
      const ok = controllerRef.current.replace(itemId, nextItem);
      if (ok) emitChange();
      return ok;
    },
    [emitChange]
  );

  const move = useCallback(
    (fromIndex: number, toIndex: number): boolean => {
      const ok = controllerRef.current.move(fromIndex, toIndex);
      if (ok) emitChange();
      return ok;
    },
    [emitChange]
  );

  const clear = useCallback(() => {
    cancelAutoplay();
    controllerRef.current.clear();
    emitChange();
  }, [cancelAutoplay, emitChange]);

  const toggleShuffle = useCallback(() => {
    const ctrl = controllerRef.current;
    ctrl.setShuffle(!ctrl.shuffle);
    sync();
  }, [sync]);

  const setRepeatMode = useCallback(
    (mode: PlaylistRepeatMode) => {
      controllerRef.current.repeatMode = mode;
      sync();
    },
    [sync]
  );

  const startAutoplayCountdown = useCallback(() => {
    const ctrl = controllerRef.current;
    const nextIdx = ctrl.peekNextIndex();
    if (nextIdx === null) {
      config.onPlaylistComplete?.();
      return false;
    }
    const nextItem = ctrl.items[nextIdx];
    if (!autoplay) return false;
    if (countdownSeconds <= 0) {
      next();
      return true;
    }
    cancelAutoplay();
    setCountdown(countdownSeconds);
    config.onAutoplayStart?.(nextItem, countdownSeconds);
    countdownTimerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (countdownTimerRef.current) {
            clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setTimeout(() => next(), 0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return true;
  }, [autoplay, countdownSeconds, cancelAutoplay, config.onAutoplayStart, config.onPlaylistComplete, next]);

  const ctrl = controllerRef.current;
  const nextIndex = ctrl.peekNextIndex();

  return useMemo(
    () => ({
      items: [...ctrl.items],
      currentIndex: ctrl.currentIndex,
      currentItem: ctrl.currentItem,
      nextItem: nextIndex !== null ? ctrl.items[nextIndex] : undefined,
      repeatMode: ctrl.repeatMode,
      shuffle: ctrl.shuffle,
      autoplay,
      countdown,
      preloadNext: !!config.preloadNext,
      onFailure: config.onFailure ?? 'skip',
      resolveSource: config.resolveSource,
      onPlaylistError: config.onPlaylistError,
      next,
      previous,
      playAt,
      add,
      remove,
      replace,
      move,
      clear,
      toggleShuffle,
      setRepeatMode,
      cancelAutoplay,
      startAutoplayCountdown,
    }),
    [
      version,
      autoplay,
      countdown,
      config.preloadNext,
      config.onFailure,
      config.resolveSource,
      config.onPlaylistError,
      next,
      previous,
      playAt,
      add,
      remove,
      replace,
      move,
      clear,
      toggleShuffle,
      setRepeatMode,
      cancelAutoplay,
      startAutoplayCountdown,
      nextIndex,
      ctrl,
    ]
  );
}

export type VidFlowPlaylistController = ReturnType<typeof useVidFlowPlaylist>;
