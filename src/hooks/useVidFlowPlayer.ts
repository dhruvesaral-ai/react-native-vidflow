import { seekBounds } from '../playback/SeekSession';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Playback, Track } from '../playback';
import type {
  AnalyticsSnapshot,
  ExternalSubtitleTrack,
  LiveState,
  LoopRange,
  PlaybackStats,
  PlayerControlResult,
  RepeatMode,
  SubtitleStyle,
  WatchProgress,
} from '../types/phase6';

export interface PlayerBridge {
  instanceId: string;
  getPlayback: () => Playback;
  getLiveState: () => LiveState;
  getStats: () => PlaybackStats;
  getAnalyticsSnapshot: () => AnalyticsSnapshot;
  resetAnalytics: () => void;
  flushAnalytics: () => Promise<void>;
  setQuality: (height: number) => void;
  getAvailableQualities: () => number[];
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  getAudioTracks: () => Track[];
  selectAudioTrack: (trackId: string) => boolean;
  setPreferredAudioLanguage: (lang: string) => void;
  getSubtitleTracks: () => Array<Track | ExternalSubtitleTrack>;
  selectSubtitle: (trackId: string) => boolean;
  disableSubtitles: () => void;
  setSubtitleOffset: (seconds: number) => void;
  setSubtitleStyle: (style: Partial<SubtitleStyle>) => void;
  setFullscreen: (full: boolean) => PlayerControlResult;
  isFullscreen: () => boolean;
  enterPip: () => Promise<PlayerControlResult>;
  exitPip: () => Promise<PlayerControlResult>;
  setLoopRange: (start: number, end: number) => PlayerControlResult<LoopRange>;
  setLoopStart: () => PlayerControlResult<number>;
  setLoopEnd: () => PlayerControlResult<LoopRange>;
  clearLoop: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  seekToLiveEdge: () => PlayerControlResult;
  saveProgress: () => Promise<WatchProgress | null>;
  getSavedProgress: () => Promise<WatchProgress | null>;
  clearProgress: () => Promise<void>;
  resumeFromLastPosition: () => Promise<PlayerControlResult<number>>;
  retry: () => void;
  cancelRetry: () => void;
  stop: () => void;
  release: () => void;
}

export function useVidFlowPlayer() {
  const [paused, setPaused] = useState(true);
  const [speed, setSpeedState] = useState(1);
  const [seekRequest, seek] = useState('');

  const pausedRef = useRef(true);
  const speedRef = useRef(1);
  const releasedRef = useRef(false);
  const bridgeRef = useRef<PlayerBridge | null>(null);

  const bind = useCallback((bridge: PlayerBridge) => {
    releasedRef.current = false;
    bridgeRef.current = bridge;
    return () => {
      if (bridgeRef.current?.instanceId === bridge.instanceId) {
        bridgeRef.current = null;
      }
    };
  }, []);

  const play = useCallback(() => {
    if (releasedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
  }, []);

  const pause = useCallback(() => {
    if (releasedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
  }, []);

  const togglePlayback = useCallback(() => {
    if (releasedRef.current) return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  }, []);

  const setSpeed = useCallback((rate: number) => {
    if (releasedRef.current) return;
    if (!Number.isFinite(rate) || rate < 0.25 || rate > 3) {
      throw RangeError('Speed outside 0.25–3');
    }
    speedRef.current = rate;
    setSpeedState(rate);
  }, []);

  const seekTo = useCallback((seconds: number) => {
    if (releasedRef.current) return;
    if (!Number.isFinite(seconds) || seconds < 0) throw RangeError('Invalid seek position');
    seek((old) => String(Number(old.split(':')[0] || 0) + 1) + ':' + seconds);
  }, []);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (releasedRef.current || !Number.isFinite(deltaSeconds)) return;
      const pb = bridgeRef.current?.getPlayback();
      const current = pb?.position ?? 0;
      const {start, end} = pb ? seekBounds(pb) : {start: 0, end: 0};
      if (pb?.live?.isLive && end <= start) return;
      const target = Math.max(start, end > start ? Math.min(end, current + deltaSeconds) : current + deltaSeconds);
      seekTo(target);
    },
    [seekTo]
  );

  const seekToPercentage = useCallback(
    (fraction: number) => {
      if (releasedRef.current || !Number.isFinite(fraction)) return;
      const pb = bridgeRef.current?.getPlayback();
      if (!pb) return;
      const {start, end} = seekBounds(pb);
      if (end <= start) return;
      const clamped = Math.max(0, Math.min(1, fraction));
      seekTo(start + clamped * (end - start));
    },
    [seekTo]
  );

  const stop = useCallback(() => {
    if (releasedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
    bridgeRef.current?.stop();
  }, []);

  const replay = useCallback(() => {
    if (releasedRef.current) return;
    seekTo(0);
    pausedRef.current = false;
    setPaused(false);
  }, [seekTo]);

  const requireBridge = (): PlayerBridge => {
    if (releasedRef.current || !bridgeRef.current) {
      throw new Error('VidFlowPlayer is not mounted or has been released');
    }
    return bridgeRef.current;
  };

  return useMemo(
    () => ({
      paused,
      speed,
      seekRequest,
      play,
      pause,
      togglePlayback,
      stop,
      replay,
      seekTo,
      seekBy,
      seekToPercentage,
      setSpeed,
      setQuality: (height: number) => {
        if (releasedRef.current) return;
        bridgeRef.current?.setQuality(height);
      },
      setAutoQuality: () => {
        if (releasedRef.current) return;
        bridgeRef.current?.setQuality(0);
      },
      getAvailableQualities: () => bridgeRef.current?.getAvailableQualities() ?? [],
      setVolume: (volume: number) => {
        if (releasedRef.current || !Number.isFinite(volume)) return;
        bridgeRef.current?.setVolume(Math.max(0, Math.min(1, volume)));
      },
      mute: () => {
        if (releasedRef.current) return;
        bridgeRef.current?.setMuted(true);
      },
      unmute: () => {
        if (releasedRef.current) return;
        bridgeRef.current?.setMuted(false);
      },
      getAudioTracks: () => bridgeRef.current?.getAudioTracks() ?? [],
      selectAudioTrack: (trackId: string) => bridgeRef.current?.selectAudioTrack(trackId) ?? false,
      setPreferredAudioLanguage: (language: string) =>
        bridgeRef.current?.setPreferredAudioLanguage(language),
      getSubtitleTracks: () => bridgeRef.current?.getSubtitleTracks() ?? [],
      selectSubtitle: (trackId: string) => bridgeRef.current?.selectSubtitle(trackId) ?? false,
      disableSubtitles: () => bridgeRef.current?.disableSubtitles(),
      setSubtitleOffset: (seconds: number) => bridgeRef.current?.setSubtitleOffset(seconds),
      setSubtitleStyle: (style: Partial<SubtitleStyle>) => bridgeRef.current?.setSubtitleStyle(style),
      enterFullscreen: (): PlayerControlResult =>
        bridgeRef.current?.setFullscreen(true) ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      exitFullscreen: (): PlayerControlResult =>
        bridgeRef.current?.setFullscreen(false) ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      toggleFullscreen: (): PlayerControlResult =>
        bridgeRef.current
          ? bridgeRef.current.setFullscreen(!bridgeRef.current.isFullscreen())
          : { supported: false, ok: false, reason: 'Player not mounted' },
      enterPictureInPicture: async (): Promise<PlayerControlResult> =>
        bridgeRef.current?.enterPip() ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      exitPictureInPicture: async (): Promise<PlayerControlResult> =>
        bridgeRef.current?.exitPip() ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      getCurrentPosition: () => bridgeRef.current?.getPlayback().position ?? 0,
      getDuration: () => bridgeRef.current?.getPlayback().duration ?? 0,
      getBufferedPosition: () => bridgeRef.current?.getPlayback().buffered ?? 0,
      getPlaybackState: () => bridgeRef.current?.getPlayback().state ?? (releasedRef.current ? 'released' : 'idle'),
      getPlaybackStats: (): PlaybackStats | null => bridgeRef.current?.getStats() ?? null,
      getAnalyticsSnapshot: (): AnalyticsSnapshot | null =>
        bridgeRef.current?.getAnalyticsSnapshot() ?? null,
      resetAnalytics: () => bridgeRef.current?.resetAnalytics(),
      flushAnalytics: async () => {
        if (bridgeRef.current) await bridgeRef.current.flushAnalytics();
      },
      setLoopRange: (start: number, end: number): PlayerControlResult<LoopRange> =>
        bridgeRef.current?.setLoopRange(start, end) ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      setLoopStart: (): PlayerControlResult<number> =>
        bridgeRef.current?.setLoopStart() ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      setLoopEnd: (): PlayerControlResult<LoopRange> =>
        bridgeRef.current?.setLoopEnd() ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      clearLoop: () => bridgeRef.current?.clearLoop(),
      setRepeatMode: (mode: RepeatMode) => bridgeRef.current?.setRepeatMode(mode),
      seekToLiveEdge: (): PlayerControlResult =>
        bridgeRef.current?.seekToLiveEdge() ?? {
          supported: false,
          ok: false,
          reason: 'Player not mounted',
        },
      isAtLiveEdge: () => bridgeRef.current?.getLiveState().atLiveEdge ?? false,
      getLiveLatency: () => bridgeRef.current?.getLiveState().latencyMs ?? null,
      getSeekableRange: () => {
        const live = bridgeRef.current?.getLiveState();
        if (live?.isLive) return { start: live.seekableStart, end: live.seekableEnd };
        const duration = bridgeRef.current?.getPlayback().duration ?? 0;
        return { start: 0, end: duration };
      },
      saveProgress: async () => requireBridge().saveProgress(),
      getSavedProgress: async () => requireBridge().getSavedProgress(),
      clearProgress: async () => requireBridge().clearProgress(),
      resumeFromLastPosition: async () => requireBridge().resumeFromLastPosition(),
      retry: () => {
        if (!releasedRef.current) bridgeRef.current?.retry();
      },
      cancelRetry: () => bridgeRef.current?.cancelRetry(),
      release: () => {
        if (releasedRef.current) return;
        releasedRef.current = true;
        pausedRef.current = true;
        setPaused(true);
        bridgeRef.current?.release();
        bridgeRef.current = null;
      },
      _bind: bind,
    }),
    [
      paused,
      speed,
      seekRequest,
      play,
      pause,
      togglePlayback,
      stop,
      replay,
      seekTo,
      seekBy,
      seekToPercentage,
      setSpeed,
      bind,
    ]
  );
}

export type VidFlowPlayerController = ReturnType<typeof useVidFlowPlayer>;
