import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { palette } from './appearance';
import { Overlay, type ControlConfig } from './Overlay';
import { defaults, idle, type Playback, type Track, type Tracks } from './playback';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { policy, rotationTarget, type LifecycleProps } from './lifecycle';
import {
  classifyLicenseState,
  createRenewalGuard,
  evaluateSecurityBlock,
  idleSecurityState,
  resolveSecurityPolicy,
  violationMessage,
  type ExternalDisplayEvent,
  type SecurityProps,
  type SecurityRuntimeState,
  type SecurityViolationType,
} from './security';
import { SecurityFallback } from './SecurityFallback';
import { WatermarkLayer } from './WatermarkLayer';
import type { WatermarkConfig } from './watermark';
import { VidFlowDownload } from './downloads';
import { useSeekSession } from './hooks/useSeekSession';
import { useVidFlowPlayer, type PlayerBridge, type VidFlowPlayerController } from './hooks/useVidFlowPlayer';
import { useVidFlowPlaylist, type VidFlowPlaylistController } from './hooks/useVidFlowPlaylist';
import { useVidFlowProgress } from './hooks/useVidFlowProgress';
import { useVidFlowAnalytics } from './hooks/useVidFlowAnalytics';
import { ThumbnailManager } from './thumbnails/ThumbnailManager';
import { LoopController, validateLoopRange } from './playback/LoopManager';
import {
  isResumableProgress,
  ProgressManager,
} from './playback/ProgressManager';
import { classifyNativeError, RetryCoordinator } from './playback/RetryManager';
import { resolveBufferConfig, resolveNetworkTarget } from './network/NetworkPolicy';
import { applyTokenRefreshToSource, TokenManager } from './network/TokenManager';
import { AnalyticsEngine } from './analytics/AnalyticsEngine';
import { activeCuesAt, parseVttSubtitles } from './subtitles/VttParser';
import { parseSrtSubtitles } from './subtitles/SrtParser';
import { canCastSource, sanitizeCastRequest } from './casting/CastingManager';
import { SubtitleRenderer } from './components/SubtitleRenderer';
import { ResumeDialog } from './components/ResumeDialog';
import { AutoplayCountdown } from './components/AutoplayCountdown';
import { PlaylistPanel } from './components/PlaylistPanel';
import type {
  AnalyticsConfig,
  AudioConfig,
  AudioRouteInfo,
  BufferConfig,
  CastDevice,
  CastingConfig,
  ExternalSubtitleTrack,
  LiveConfig,
  LiveState,
  LoopEvent,
  NetworkPolicyConfig,
  NetworkState,
  PlayerControlResult,
  PlayerSlotRenderers,
  RepeatConfig,
  RepeatMode,
  ResolvedThumbnail,
  ResumePlaybackConfig,
  RetryPolicyConfig,
  SubtitleCue,
  SubtitlesConfig,
  SubtitleStyle,
  ThumbnailsConfig,
  TokenProvider,
  TokenRefreshReason,
  VidFlowError,
  WatchProgress,
} from './types/phase6';
import {
  View,
  Animated,
  StyleSheet,
  Platform,
  StatusBar,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import NativePlayer from './DhruvVidFlowNativeComponent';
import { configuration, type Source } from './source';

export { useVidFlowPlayer, type VidFlowPlayerController } from './hooks/useVidFlowPlayer';
export { useVidFlowPlaylist, type VidFlowPlaylistController } from './hooks/useVidFlowPlaylist';
export { useVidFlowProgress } from './hooks/useVidFlowProgress';
export { useVidFlowAnalytics } from './hooks/useVidFlowAnalytics';
export {
  createMemoryProgressStorage,
  progressStorageKey,
} from './playback/ProgressManager';
export { parseThumbnailVtt, findThumbnailCue, computeSpriteThumbnail } from './thumbnails/SpriteParser';
export { parseVttSubtitles, activeCuesAt } from './subtitles/VttParser';
export { parseSrtSubtitles } from './subtitles/SrtParser';
export { mergeWatchRanges, addWatchRange, totalUniqueWatched } from './analytics/WatchedRanges';
export { WatchTimeTracker } from './analytics/WatchTimeTracker';
export { AnalyticsEngine } from './analytics/AnalyticsEngine';
export { validateLoopRange } from './playback/LoopManager';
export { classifyNativeError, computeBackoffDelay } from './playback/RetryManager';
export { resolveBufferConfig, resolveNetworkTarget } from './network/NetworkPolicy';

export type { LifecycleProps, FullscreenOptions } from './lifecycle';
export type { Source, OnlineSource } from './source';
export type { Playback, Chapter, Tracks, Track } from './playback';
export type { IconName, IconRenderer, PlayerTheme } from './appearance';
export type { ControlConfig } from './Overlay';
export type {
  SecurityAction,
  SecurityViolationType,
  LicenseStatus,
  ScreenCaptureEvent,
  ScreenshotEvent,
  ExternalDisplayEvent,
  SecurityViolationEvent,
  LicenseEvent,
  SecurityFallbackInfo,
  SecurityConfig,
  LicenseRenewalContext,
  LicenseOptions,
  SecurityProps,
} from './security';
export type {
  WatermarkMode,
  WatermarkPresetPosition,
  WatermarkPosition,
  TextWatermarkConfig,
  ImageWatermarkConfig,
  ComponentWatermarkConfig,
  WatermarkConfig,
} from './watermark';
export * from './types/phase6';

type SourceOrPlaylistProps =
  | { source: Source; playlist?: never }
  | { playlist: VidFlowPlaylistController; source?: never };

export type Phase6Props = PlayerSlotRenderers & {
  thumbnails?: ThumbnailsConfig;
  onThumbnailLoad?: (info: { time: number; thumbnail: ResolvedThumbnail }) => void;
  onThumbnailError?: (error: unknown) => void;

  repeat?: RepeatConfig;
  onLoopStart?: (event: LoopEvent) => void;
  onLoopComplete?: (event: LoopEvent) => void;
  onLoopRangeChange?: (range?: { start: number; end: number }) => void;
  onRepeatModeChange?: (mode: RepeatMode) => void;

  resumePlayback?: ResumePlaybackConfig;
  onProgressSaved?: (progress: WatchProgress) => void;
  onProgressRestored?: (progress: WatchProgress) => void;
  onResumeAvailable?: (progress: WatchProgress) => void;
  onVideoCompleted?: (progress: WatchProgress) => void;
  onProgressStorageError?: (error: unknown) => void;

  subtitles?: SubtitlesConfig;
  onSubtitleChange?: (trackId: string | null) => void;
  onSubtitleLoad?: (track: ExternalSubtitleTrack, cueCount: number) => void;
  onSubtitleError?: (error: unknown) => void;

  audio?: AudioConfig;
  onAudioTrackChange?: (trackId: string) => void;
  onAudioTracksAvailable?: (tracks: Track[]) => void;
  onAudioRouteChange?: (route: AudioRouteInfo) => void;
  onVolumeChange?: (volume: number) => void;
  onMuteChange?: (muted: boolean) => void;

  networkPolicy?: NetworkPolicyConfig;
  onNetworkChange?: (state: NetworkState) => void;
  onConnectionLost?: () => void;
  onConnectionRestored?: () => void;
  onBandwidthUpdate?: (bitrate: number) => void;
  onQualityChange?: (height: number) => void;
  onDataSaverChange?: (enabled: boolean) => void;

  bufferConfig?: BufferConfig;

  retryPolicy?: RetryPolicyConfig;
  onError?: (error: VidFlowError) => void;
  onRetry?: (info: { attempt: number; delayMs: number; error: VidFlowError }) => void;
  onRetrySuccess?: (info: { attempt: number }) => void;
  onRetryExhausted?: (error: VidFlowError) => void;
  onRecovery?: (info: { position: number }) => void;
  onRetryCancelled?: () => void;

  tokenProvider?: TokenProvider;
  onTokenRefreshStart?: (reason: TokenRefreshReason) => void;
  onTokenRefreshSuccess?: (reason: TokenRefreshReason) => void;
  onTokenRefreshError?: (error: unknown) => void;
  onLicenseRenewalRequired?: () => void;

  analytics?: AnalyticsConfig;
  live?: LiveConfig;

  casting?: CastingConfig;
  onCastConnecting?: (device?: CastDevice) => void;
  onCastConnected?: (device?: CastDevice) => void;
  onCastDisconnected?: () => void;
  onCastError?: (error: unknown) => void;
  onExternalPlaybackChange?: (active: boolean) => void;
  onCastDeviceChange?: (devices: CastDevice[]) => void;
};

export type PlayerProps = ControlConfig &
  LifecycleProps &
  SecurityProps &
  Phase6Props &
  SourceOrPlaylistProps & {
    player: VidFlowPlayerController;
    controls?: boolean | 'native';
    style?: StyleProp<ViewStyle>;
    watermarks?: WatermarkConfig[];
    onPlayback?: (event: Playback) => void;
  };

function parseJson(raw: string): Record<string, unknown> {
  if (!raw || raw[0] !== '{') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

let instanceCounter = 0;

export function VidFlowPlayer(props: PlayerProps) {
  const { source, playlist } = props;
  const activeItem = playlist?.currentItem;
  const [resolvedPlaylistSource, setResolvedPlaylistSource] = useState<Source | undefined>(
    activeItem?.source
  );

  useEffect(() => {
    if (!playlist) {
      setResolvedPlaylistSource(undefined);
      return;
    }
    const item = playlist.currentItem;
    if (!item) {
      setResolvedPlaylistSource(undefined);
      return;
    }
    if (item.source) {
      setResolvedPlaylistSource(item.source);
      return;
    }
    if (playlist.resolveSource) {
      const controller = new AbortController();
      playlist
        .resolveSource(item, controller.signal)
        .then((nextSource) => {
          if (!controller.signal.aborted) setResolvedPlaylistSource(nextSource);
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            playlist.onPlaylistError?.({ item, message: String(err) });
          }
        });
      return () => controller.abort();
    }
  }, [playlist?.currentItem?.id, playlist?.currentIndex, playlist?.resolveSource]);

  const effectiveSource = source ?? resolvedPlaylistSource;
  if (!effectiveSource) {
    return (
      <View
        style={[
          { backgroundColor: props.theme?.background ?? palette.background, aspectRatio: 16 / 9 },
          props.style,
        ]}
      />
    );
  }
  const config = configuration(effectiveSource, Platform.OS);
  return <Session {...props} effectiveSource={effectiveSource} baseConfig={config} />;
}

function Session({
  player,
  controls = false,
  style,
  onPlayback,
  baseConfig,
  effectiveSource,
  playlist,
  security,
  watermarks,
  licenseOptions,
  onScreenCaptureChange,
  onScreenshotDetected,
  onExternalDisplayChange,
  onSecurityViolation,
  onLicenseExpired,
  onLicenseExpiring,
  onLicenseRenewed,
  thumbnails: propThumbnails,
  repeat: propRepeat,
  resumePlayback,
  subtitles: propSubtitles,
  audio,
  networkPolicy,
  bufferConfig,
  retryPolicy,
  tokenProvider,
  analytics,
  live: liveConfig,
  casting,
  ...ui
}: PlayerProps & { effectiveSource: Source; baseConfig: string }) {
  const instanceId = useRef(`vf_${++instanceCounter}`).current;
  const { pictureInPicture, backgroundPlayback, fullscreenOptions, onPipChange, onLifecycleError } =
    ui;

  const activeItem = playlist?.currentItem;
  const effectiveTitle = ui.title ?? activeItem?.title;
  const effectiveChapters = ui.chapters ?? activeItem?.chapters;
  const effectiveThumbnails = propThumbnails ?? activeItem?.thumbnails;
  const effectiveSubtitles = propSubtitles ?? activeItem?.subtitles;

  const [pip, pipState] = useState(false);
  const [request, requestPip] = useState('');
  const [commandRequest, setCommandRequest] = useState('');
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const lastLandscape = useRef(landscape);
  const full = !!ui.fullscreen;
  const lifecycle = policy({ pictureInPicture, backgroundPlayback, fullscreenOptions }, full);
  const skipRotation = useRef(false);

  const sendCommand = useCallback((cmd: string, arg = '') => {
    setCommandRequest((old) => String(Number(old.split(':')[0] || 0) + 1) + `:${cmd}:${arg}`);
  }, []);

  const [sourceOverride, setSourceOverride] = useState<Source | undefined>(undefined);
  const activeSource = sourceOverride ?? effectiveSource;
  const config = useMemo(
    () => (sourceOverride ? configuration(sourceOverride, Platform.OS) : baseConfig),
    [sourceOverride, baseConfig]
  );
  const videoId = activeSource.type === 'offline' ? activeSource.videoId : undefined;
  const mediaId = resumePlayback?.mediaId ?? analytics?.mediaId ?? activeItem?.id ?? videoId ?? 'default';

  const [secState, setSecState] = useState<SecurityRuntimeState>(idleSecurityState);
  const [retryingSecurity, setRetryingSecurity] = useState(false);
  const pausedBySecurity = useRef(false);
  const renewalGuard = useRef(createRenewalGuard()).current;
  const notifiedLicense = useRef({ expiring: false, expired: false });

  const secPolicy = useMemo(
    () => resolveSecurityPolicy(security, licenseOptions),
    [
      security?.preventScreenshots,
      security?.preventScreenRecording,
      security?.protectAppSwitcher,
      security?.allowExternalDisplay,
      security?.allowAirPlay,
      security?.captureAction,
      licenseOptions?.expirationWarningSeconds,
    ]
  );

  const securityBlock = useMemo(
    () => evaluateSecurityBlock(secPolicy, secState, security?.messages),
    [secPolicy, secState, security?.messages]
  );

  useEffect(() => {
    const desired = rotationTarget(
      lastLandscape.current,
      landscape,
      full,
      !!fullscreenOptions?.autoRotate,
      pip || skipRotation.current,
      fullscreenOptions?.orientation
    );
    lastLandscape.current = landscape;
    if (desired !== undefined) ui.onFullscreenChange?.(desired);
  }, [
    landscape,
    full,
    pip,
    fullscreenOptions?.autoRotate,
    fullscreenOptions?.orientation,
    ui.onFullscreenChange,
  ]);

  useEffect(() => {
    if (!pip && skipRotation.current) {
      const timeout = setTimeout(() => {
        skipRotation.current = false;
      }, 500);
      return () => clearTimeout(timeout);
    }
  }, [pip]);

  const [event, report] = useState<Playback>(idle);
  const [options, set] = useState(() => ({
    ...defaults,
    volume: audio?.volume ?? defaults.volume,
  }));
  const [muted, setMuted] = useState(!!audio?.muted);
  const [preferredAudioLang, setPreferredAudioLang] = useState(audio?.preferredLanguage ?? '');
  const [revision, bump] = useState(0);
  const seekSync = useSeekSession(config, revision, player.seekRequest, player.seekTo);
  const [size, resize] = useState({ width: 0, height: 0 });
  const [controlsVisible, setControlsVisible] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const insets = React.useContext(SafeAreaInsetsContext);
  const activeInsets = ui.insets ?? insets ?? undefined;

  // Phase 6 runtime managers
  const analyticsEngine = useRef(
    new AnalyticsEngine(Platform.OS === 'ios' ? 'ios' : 'android')
  ).current;
  const thumbnailManager = useRef(new ThumbnailManager()).current;
  const loopController = useRef(new LoopController()).current;
  const progressManager = useRef(new ProgressManager()).current;
  const retryCoordinator = useRef(new RetryCoordinator()).current;
  const tokenManager = useRef(new TokenManager()).current;

  const [loopUiRange, setLoopUiRange] = useState<{ start: number; end: number } | undefined>(undefined);
  const [loopCount, setLoopCount] = useState(0);
  const pendingLoopStart = useRef<number | undefined>(undefined);

  const [scrubThumbnail, setScrubThumbnail] = useState<ResolvedThumbnail | null>(null);
  const [scrubLoading, setScrubLoading] = useState(false);
  const frameResolverRef = useRef<((uri: string) => void) | null>(null);

  const [externalSubCues, setExternalSubCues] = useState<SubtitleCue[]>([]);
  const [selectedExtSubId, setSelectedExtSubId] = useState('');
  const [subtitleOffset, setSubtitleOffset] = useState(effectiveSubtitles?.offsetSeconds ?? 0);
  const [subtitleStyle, setSubtitleStyleState] = useState<SubtitleStyle>(
    effectiveSubtitles?.style ?? {}
  );

  const [networkState, setNetworkState] = useState<NetworkState>({
    connected: true,
    type: 'unknown',
    metered: false,
  });
  const [resumePrompt, setResumePrompt] = useState<WatchProgress | null>(null);
  const latestRequest = useRef(player.seekRequest);
  useLayoutEffect(() => { latestRequest.current = player.seekRequest; }, [player.seekRequest]);
  const attemptedAuthRefresh = useRef(false);
  const pendingRecoverySeek = useRef<number | null>(null);
  const lastPlaybackRef = useRef<Playback>(idle);
  const [castConnected, setCastConnected] = useState(false);
  const [liveState, setLiveState] = useState<LiveState>({
    isLive: false,
    seekableStart: 0,
    seekableEnd: 0,
    latencyMs: null,
    atLiveEdge: false,
  });

  useLayoutEffect(() => {
    analyticsEngine.configure(analytics);
  }, [analytics, analyticsEngine]);

  useEffect(() => {
    tokenManager.configure(tokenProvider);
    return () => tokenManager.cancelAll();
  }, [tokenProvider, tokenManager]);

  useEffect(() => {
    if (audio?.muted !== undefined) setMuted(audio.muted);
    if (audio?.volume !== undefined) set((v) => ({ ...v, volume: audio.volume! }));
    if (audio?.preferredLanguage !== undefined) setPreferredAudioLang(audio.preferredLanguage);
  }, [audio?.muted, audio?.volume, audio?.preferredLanguage]);

  // Configure thumbnails on source/config change
  useEffect(() => {
    const isDrm = activeSource.type !== 'offline' && !!activeSource.drm;
    thumbnailManager.configure(effectiveThumbnails, {
      isDrm,
      nativeExtractor:
        !isDrm && effectiveThumbnails?.type === 'native'
          ? (timeSec) =>
              new Promise((resolve) => {
                frameResolverRef.current = resolve;
                sendCommand('extractFrame', String(timeSec));
                setTimeout(() => {
                  if (frameResolverRef.current === resolve) {
                    frameResolverRef.current = null;
                    resolve(null);
                  }
                }, 3000);
              })
          : undefined,
    });
    if (effectiveThumbnails?.enabled && effectiveThumbnails.preload) {
      void thumbnailManager.preload().catch((err) => ui.onThumbnailError?.(err));
    }
    return () => thumbnailManager.dispose();
  }, [effectiveThumbnails, activeSource, thumbnailManager, sendCommand]);

  // Configure external subtitles
  useEffect(() => {
    setSubtitleOffset(effectiveSubtitles?.offsetSeconds ?? 0);
    setSubtitleStyleState(effectiveSubtitles?.style ?? {});
    if (!effectiveSubtitles?.enabled || !effectiveSubtitles.tracks?.length) {
      setSelectedExtSubId('');
      setExternalSubCues([]);
      return;
    }
    const tracks = effectiveSubtitles.tracks;
    const preferred =
      (effectiveSubtitles.selectedTrackId &&
        tracks.find((t) => t.id === effectiveSubtitles.selectedTrackId)) ||
      (effectiveSubtitles.defaultLanguage &&
        tracks.find((t) => t.language === effectiveSubtitles.defaultLanguage)) ||
      tracks.find((t) => t.isDefault) ||
      tracks[0];
    setSelectedExtSubId(preferred?.id ?? '');
  }, [effectiveSubtitles]);

  useEffect(() => {
    if (!selectedExtSubId || !effectiveSubtitles?.enabled) {
      setExternalSubCues([]);
      return;
    }
    const track = effectiveSubtitles.tracks?.find((t) => t.id === selectedExtSubId);
    if (!track) {
      setExternalSubCues([]);
      return;
    }
    const controller = new AbortController();
    const loadTrack = async () => {
      try {
        const cues = effectiveSubtitles.provider
          ? await effectiveSubtitles.provider.loadTrack(track, controller.signal)
          : await fetch(track.uri, { signal: controller.signal })
              .then((res) => {
                if (!res.ok) throw new Error(`Subtitle HTTP ${res.status}`);
                return res.text();
              })
              .then((txt) =>
                track.type === 'srt' ? parseSrtSubtitles(txt) : parseVttSubtitles(txt)
              );
        if (!controller.signal.aborted) {
          setExternalSubCues(cues);
          ui.onSubtitleLoad?.(track, cues.length);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setExternalSubCues([]);
          ui.onSubtitleError?.(err);
        }
      }
    };
    void loadTrack();
    return () => controller.abort();
  }, [selectedExtSubId, effectiveSubtitles]);

  // Source change reset + resume load + analytics session start
  useLayoutEffect(() => {
    let active = true;
    const saveOutgoing = progressManager.sessionSaver(resumePlayback);
    attemptedAuthRefresh.current = false;
    pendingRecoverySeek.current = null;
    report(idle);
    lastPlaybackRef.current = idle;
    set(defaults);
    setSourceOverride(undefined);
    setSecState((prev) => ({
      ...prev,
      drmOutputViolation: false,
      licenseExpired: false,
    }));
    notifiedLicense.current = { expiring: false, expired: false };
    pausedBySecurity.current = false;
    renewalGuard.reset();
    retryCoordinator.reset();
    tokenManager.onSourceChanged();
    const initialRequest = player.seekRequest;
    setResumePrompt(null);

    analyticsEngine.startSession(mediaId, effectiveSource.type);

    if (resumePlayback?.enabled) {
      progressManager
        .load(resumePlayback)
        .then((saved) => {
          if (!active || !saved) return;
          if (saved.watchedRanges?.length) {
            analyticsEngine.restoreWatchedRanges(saved.watchedRanges);
          }
          if (latestRequest.current !== initialRequest) return;
          if (
            isResumableProgress(
              saved,
              resumePlayback.minimumPosition ?? 15,
              resumePlayback.completionThreshold ?? 0.95
            )
          ) {
            ui.onResumeAvailable?.(saved);
            if (resumePlayback.showPrompt) {
              setResumePrompt(saved);
            } else if (resumePlayback.autoResume !== false) {
              player.seekTo(saved.position);
              ui.onProgressRestored?.(saved);
            }
          }
        })
        .catch((err) => {
          if (active) ui.onProgressStorageError?.(err);
        });
    }

    return () => {
      active = false;
      renewalGuard.reset();
      tokenManager.onSourceChanged();
      retryCoordinator.cancel();
      const { position, duration } = lastPlaybackRef.current;
      if (position > 0) {
        void saveOutgoing(position, duration,
          analyticsEngine.getSnapshot().watchedRanges
        ).catch((err) => ui.onProgressStorageError?.(err));
      }
      analyticsEngine.endSession();
    };
  }, [baseConfig, mediaId, resumePlayback?.enabled, resumePlayback?.accountId,
      resumePlayback?.contentRevision, resumePlayback?.mediaId]);

  // Configure repeat/loop
  const repeatJson = useMemo(() => {
    loopController.configure(
      propRepeat,
      event.duration,
      effectiveChapters ?? [],
      liveState.isLive,
      liveState.seekableEnd > liveState.seekableStart
    );
    setLoopUiRange(loopController.range);
    setLoopCount(loopController.iteration);
    return JSON.stringify({
      mode: loopController.mode,
      start: loopController.range?.start ?? -1,
      end: loopController.range?.end ?? -1,
      count: loopController.maxCount ?? 0,
      pauseOnComplete: loopController.pauseOnComplete,
    });
  }, [propRepeat, event.duration, effectiveChapters, liveState.isLive]);

  const resolvedBuffer = useMemo(() => resolveBufferConfig(bufferConfig), [bufferConfig]);
  const bufferJson = useMemo(() => JSON.stringify(resolvedBuffer), [resolvedBuffer]);

  const preloadJson = useMemo(() => {
    if (!playlist?.preloadNext || !playlist.nextItem?.source) return '';
    try {
      return configuration(playlist.nextItem.source, Platform.OS);
    } catch {
      return '';
    }
  }, [playlist?.preloadNext, playlist?.nextItem?.id]);

  // Casting subscription
  useEffect(() => {
    const adapter = casting?.adapter;
    if (!casting?.enabled || !adapter?.subscribe) return;
    return adapter.subscribe((ev) => {
      if (ev.state === 'connecting') ui.onCastConnecting?.(ev.device);
      else if (ev.state === 'connected') {
        setCastConnected(true);
        player.pause();
        ui.onCastConnected?.(ev.device);
      } else if (ev.state === 'disconnected') {
        setCastConnected(false);
        if (typeof ev.position === 'number' && ev.position > 0) {
          player.seekTo(ev.position);
        }
        ui.onCastDisconnected?.();
      } else if (ev.state === 'error') {
        ui.onCastError?.(ev.error);
      }
    });
  }, [casting?.enabled, casting?.adapter, player]);

  const attemptRenewal = useCallback(
    async (reason: 'expiring' | 'expired', force = false): Promise<boolean> => {
      const handler = licenseOptions?.onRenewLicense;
      if (!handler) return false;
      return renewalGuard.run(async (isCurrent) => {
        try {
          const result = await handler({ reason, videoId });
          if (!isCurrent()) return false;
          if (activeSource.type === 'offline') {
            if (result && typeof result === 'object' && 'uri' in result) {
              await VidFlowDownload.renewLicense({
                videoId: activeSource.videoId,
                url: result.uri,
                type: result.type,
                drm: result.drm,
              });
              if (!isCurrent()) return false;
            }
            bump((v) => v + 1);
          } else if (result && typeof result === 'object') {
            if ('uri' in result) {
              setSourceOverride(result);
            } else if ('licenseUrl' in result) {
              setSourceOverride({ ...activeSource, drm: result });
            }
          }
          notifiedLicense.current = { expiring: false, expired: false };
          setSecState((prev) => (prev.licenseExpired ? { ...prev, licenseExpired: false } : prev));
          onLicenseRenewed?.({
            videoId,
            remainingSeconds: null,
            status: 'valid',
            timestamp: Date.now(),
          });
          return true;
        } catch {
          return false;
        }
      }, force);
    },
    [licenseOptions?.onRenewLicense, activeSource, videoId, onLicenseRenewed, renewalGuard]
  );

  // Proactive token refresh via TokenProvider
  const runTokenRefresh = useCallback(
    async (reason: TokenRefreshReason): Promise<boolean> => {
      if (!tokenProvider) return false;
      ui.onTokenRefreshStart?.(reason);
      try {
        const refreshed = await tokenManager.refresh(reason, mediaId);
        if (!refreshed) return false;
        setSourceOverride((prev) => applyTokenRefreshToSource(prev ?? effectiveSource, refreshed));
        if (refreshed.expiresAt) {
          tokenManager.scheduleProactive(refreshed.expiresAt, () => {
            void runTokenRefresh('TOKEN_EXPIRING');
          });
        }
        ui.onTokenRefreshSuccess?.(reason);
        return true;
      } catch (err) {
        ui.onTokenRefreshError?.(err);
        return false;
      }
    },
    [tokenProvider, tokenManager, mediaId, effectiveSource]
  );

  // Monitor client-provided license expiration timestamp if supplied.
  useEffect(() => {
    const expiresAt = licenseOptions?.expiresAt;
    if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return;
    const warning = secPolicy.expirationWarningSeconds;
    const check = () => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      const status = classifyLicenseState(remaining, warning);
      if (status === 'expired') {
        if (!notifiedLicense.current.expired) {
          notifiedLicense.current.expired = true;
          setSecState((prev) => (prev.licenseExpired ? prev : { ...prev, licenseExpired: true }));
          onLicenseExpired?.({ videoId, remainingSeconds: 0, status: 'expired', timestamp: Date.now() });
          onSecurityViolation?.({
            type: 'license_expired',
            message: violationMessage('license_expired', security?.messages),
            action: 'pause',
            active: true,
          });
          void attemptRenewal('expired', false);
        }
      } else if (status === 'expiring') {
        if (!notifiedLicense.current.expiring) {
          notifiedLicense.current.expiring = true;
          onLicenseExpiring?.({
            videoId,
            remainingSeconds: remaining,
            status: 'expiring',
            timestamp: Date.now(),
          });
          void attemptRenewal('expiring', false);
        }
      }
    };
    check();
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [
    licenseOptions?.expiresAt,
    secPolicy.expirationWarningSeconds,
    videoId,
    security?.messages,
    onLicenseExpired,
    onLicenseExpiring,
    onSecurityViolation,
    attemptRenewal,
  ]);

  // Enforce pause when a blocking security restriction becomes active.
  useEffect(() => {
    if (securityBlock.blocked && securityBlock.shouldPause && !player.paused) {
      pausedBySecurity.current = true;
      player.pause();
    } else if (!securityBlock.blocked && pausedBySecurity.current) {
      pausedBySecurity.current = false;
      player.play();
    }
  }, [securityBlock.blocked, securityBlock.shouldPause, player]);

  // Network-aware quality target
  const networkTarget = useMemo(
    () => resolveNetworkTarget(networkState, networkPolicy, options.quality),
    [networkState, networkPolicy, options.quality]
  );

  // Bind imperative controller bridge (Module 15)
  useEffect(() => {
    const bridge: PlayerBridge = {
      instanceId,
      getPlayback: () => lastPlaybackRef.current,
      getLiveState: () => liveState,
      getStats: () => analyticsEngine.getPlaybackStats(),
      getAnalyticsSnapshot: () => analyticsEngine.getSnapshot(),
      resetAnalytics: () => analyticsEngine.reset(mediaId),
      flushAnalytics: () => analyticsEngine.flush(),
      setQuality: (h: number) => {
        set((v) => ({ ...v, quality: h }));
        ui.onQualityChange?.(h);
      },
      getAvailableQualities: () => lastPlaybackRef.current.tracks?.heights ?? [],
      setVolume: (vol: number) => {
        set((v) => ({ ...v, volume: vol }));
        ui.onVolumeChange?.(vol);
      },
      setMuted: (m: boolean) => {
        setMuted(m);
        ui.onMuteChange?.(m);
      },
      getAudioTracks: () => lastPlaybackRef.current.tracks?.audio ?? [],
      selectAudioTrack: (id: string) => {
        set((v) => ({ ...v, audio: id }));
        ui.onAudioTrackChange?.(id);
        return true;
      },
      setPreferredAudioLanguage: (lang: string) => setPreferredAudioLang(lang),
      getSubtitleTracks: () => [
        ...(effectiveSubtitles?.tracks ?? []),
        ...(lastPlaybackRef.current.tracks?.subtitles ?? []),
      ],
      selectSubtitle: (id: string) => {
        const isExt = !!effectiveSubtitles?.tracks?.some((t) => t.id === id);
        if (isExt) {
          setSelectedExtSubId(id);
          set((v) => ({ ...v, subtitles: 'off' }));
        } else {
          setSelectedExtSubId('');
          set((v) => ({ ...v, subtitles: id }));
        }
        ui.onSubtitleChange?.(id);
        return true;
      },
      disableSubtitles: () => {
        setSelectedExtSubId('');
        set((v) => ({ ...v, subtitles: 'off' }));
        ui.onSubtitleChange?.(null);
      },
      setSubtitleOffset: (sec: number) => setSubtitleOffset(sec),
      setSubtitleStyle: (patch: Partial<SubtitleStyle>) =>
        setSubtitleStyleState((prev) => ({ ...prev, ...patch })),
      setFullscreen: (nextFull: boolean): PlayerControlResult => {
        if (!ui.onFullscreenChange) {
          return { supported: false, ok: false, reason: 'onFullscreenChange prop is required' };
        }
        ui.onFullscreenChange(nextFull);
        return { supported: true, ok: true };
      },
      isFullscreen: () => full,
      enterPip: async (): Promise<PlayerControlResult> => {
        if (!lifecycle.pip) {
          return { supported: false, ok: false, reason: 'pictureInPicture.enabled is false' };
        }
        requestPip((v) => String(Number(v || 0) + 1));
        return { supported: true, ok: true };
      },
      exitPip: async (): Promise<PlayerControlResult> => {
        if (Platform.OS === 'android') {
          return {
            supported: false,
            ok: false,
            reason: 'Android does not support programmatic Picture-in-Picture exit',
          };
        }
        sendCommand('exitPip');
        return { supported: true, ok: true };
      },
      setLoopRange: (start: number, end: number) => {
        const check = validateLoopRange(start, end, {
          duration: lastPlaybackRef.current.duration,
          seekableStart: liveState.seekableStart,
          seekableEnd: liveState.seekableEnd,
          isLive: liveState.isLive,
          liveSeekable: liveState.seekableEnd > liveState.seekableStart,
          minDuration: propRepeat?.minDuration,
        });
        if (!check.valid) return { supported: true, ok: false, reason: check.reason };
        loopController.mode = 'range';
        loopController.range = check.range;
        setLoopUiRange(check.range);
        ui.onLoopRangeChange?.(check.range);
        ui.onRepeatModeChange?.('range');
        return { supported: true, ok: true, value: check.range };
      },
      setLoopStart: () => {
        const pos = lastPlaybackRef.current.position;
        pendingLoopStart.current = pos;
        return { supported: true, ok: true, value: pos };
      },
      setLoopEnd: () => {
        const start = pendingLoopStart.current ?? 0;
        const end = lastPlaybackRef.current.position;
        return bridge.setLoopRange(start, end);
      },
      clearLoop: () => {
        pendingLoopStart.current = undefined;
        loopController.mode = 'off';
        loopController.range = undefined;
        setLoopUiRange(undefined);
        setLoopCount(0);
        ui.onLoopRangeChange?.(undefined);
        ui.onRepeatModeChange?.('off');
      },
      setRepeatMode: (mode: RepeatMode) => {
        loopController.mode = mode;
        if (mode !== 'range') setLoopUiRange(undefined);
        ui.onRepeatModeChange?.(mode);
      },
      seekToLiveEdge: () => {
        if (!liveState.isLive) {
          return { supported: false, ok: false, reason: 'Current stream is not live' };
        }
        sendCommand('seekToLiveEdge');
        return { supported: true, ok: true };
      },
      saveProgress: async () => {
        if (!resumePlayback) return null;
        const saved = await progressManager.save(
          resumePlayback,
          lastPlaybackRef.current.position,
          lastPlaybackRef.current.duration,
          analyticsEngine.getSnapshot().watchedRanges
        );
        if (saved) ui.onProgressSaved?.(saved);
        return saved;
      },
      getSavedProgress: async () =>
        resumePlayback ? progressManager.load(resumePlayback, lastPlaybackRef.current.duration) : null,
      clearProgress: async () => {
        if (resumePlayback) await progressManager.clear(resumePlayback);
      },
      resumeFromLastPosition: async () => {
        if (!resumePlayback) {
          return { supported: false, ok: false, reason: 'resumePlayback is not configured' };
        }
        const saved = await progressManager.load(resumePlayback, lastPlaybackRef.current.duration);
        if (!saved) return { supported: true, ok: false, reason: 'No saved progress found' };
        player.seekTo(saved.position);
        ui.onProgressRestored?.(saved);
        return { supported: true, ok: true, value: saved.position };
      },
      retry: () => retry(),
      cancelRetry: () => {
        retryCoordinator.cancel();
        ui.onRetryCancelled?.();
      },
      stop: () => sendCommand('stop'),
      release: () => {
        renewalGuard.reset();
        retryCoordinator.cancel();
        tokenManager.cancelAll();
        thumbnailManager.dispose();
        analyticsEngine.endSession();
      },
    };
    return player._bind(bridge);
  }, [
    instanceId,
    player,
    mediaId,
    full,
    lifecycle.pip,
    liveState,
    effectiveSubtitles,
    propRepeat?.minDuration,
    resumePlayback,
    sendCommand,
  ]);

  const retry = () => {
    attemptedAuthRefresh.current = false;
    retryCoordinator.cancel();
    report(idle);
    if (pip) {
      pipState(false);
      onPipChange?.(false);
    }
    requestPip('');
    bump((v) => v + 1);
    player.play();
  };

  const retrySecurity = async () => {
    if (retryingSecurity) return;
    setRetryingSecurity(true);
    try {
      if (secState.licenseExpired) {
        const renewed = await attemptRenewal('expired', true);
        if (renewed) {
          pausedBySecurity.current = false;
          player.play();
        }
        return;
      }
      if (secState.drmOutputViolation) {
        setSecState((prev) => ({ ...prev, drmOutputViolation: false }));
        bump((v) => v + 1);
        player.play();
        return;
      }
      if (!securityBlock.blocked) {
        pausedBySecurity.current = false;
        player.play();
      }
    } finally {
      setRetryingSecurity(false);
    }
  };

  const emitViolation = (type: SecurityViolationType, active: boolean) => {
    onSecurityViolation?.({
      type,
      message: violationMessage(type, security?.messages),
      action: type === 'license_expired' || type === 'drm_output_protection' ? 'pause' : secPolicy.captureAction,
      active,
    });
  };

  const handleNativeSecurity = (kind: string, value: string) => {
    const data = parseJson(value);
    if (kind === 'capture') {
      const captured = data.captured !== undefined ? !!data.captured : value === 'true';
      setSecState((prev) =>
        prev.screenCaptured === captured ? prev : { ...prev, screenCaptured: captured }
      );
      onScreenCaptureChange?.({ captured, platform: Platform.OS });
      if (secPolicy.preventScreenRecording) {
        emitViolation('screen_recording', captured);
      }
      return;
    }
    if (kind === 'screenshot') {
      onScreenshotDetected?.({ timestamp: Date.now(), platform: Platform.OS });
      if (secPolicy.preventScreenshots) {
        emitViolation('screenshot', true);
      }
      return;
    }
    if (kind === 'external_display') {
      const connected = !!data.connected;
      const rawType = data.type;
      const displayType: ExternalDisplayEvent['type'] =
        rawType === 'airplay' || rawType === 'external' ? rawType : 'unknown';
      if (displayType === 'airplay') {
        ui.onExternalPlaybackChange?.(connected);
      }
      setSecState((prev) => {
        if (displayType === 'airplay') {
          return prev.airPlayActive === connected ? prev : { ...prev, airPlayActive: connected };
        }
        return prev.externalDisplayConnected === connected
          ? prev
          : { ...prev, externalDisplayConnected: connected };
      });
      onExternalDisplayChange?.({ connected, type: displayType, platform: Platform.OS });
      if (displayType === 'airplay' && !secPolicy.allowAirPlay) {
        emitViolation('airplay', connected);
      } else if (displayType !== 'airplay' && !secPolicy.allowExternalDisplay) {
        emitViolation('external_display', connected);
      }
      return;
    }
    if (kind === 'drm_output_protection') {
      const active = value !== 'false';
      setSecState((prev) =>
        prev.drmOutputViolation === active ? prev : { ...prev, drmOutputViolation: active }
      );
      emitViolation('drm_output_protection', active);
      return;
    }
    if (kind === 'license_expiring') {
      const remainingSeconds =
        typeof data.remainingSeconds === 'number' ? data.remainingSeconds : null;
      if (!notifiedLicense.current.expiring) {
        notifiedLicense.current.expiring = true;
        onLicenseExpiring?.({
          videoId: (typeof data.videoId === 'string' ? data.videoId : undefined) ?? videoId,
          remainingSeconds,
          status: 'expiring',
          timestamp: Date.now(),
        });
        void attemptRenewal('expiring', false);
      }
      return;
    }
    if (kind === 'license_expired') {
      const remainingSeconds =
        typeof data.remainingSeconds === 'number' ? data.remainingSeconds : 0;
      setSecState((prev) => (prev.licenseExpired ? prev : { ...prev, licenseExpired: true }));
      if (!notifiedLicense.current.expired) {
        notifiedLicense.current.expired = true;
        onLicenseExpired?.({
          videoId: (typeof data.videoId === 'string' ? data.videoId : undefined) ?? videoId,
          remainingSeconds,
          status: 'expired',
          timestamp: Date.now(),
        });
        emitViolation('license_expired', true);
        void attemptRenewal('expired', false);
      }
    }
  };

  const handlePhase6NativeEvent = (kind: string, value: string) => {
    const data = parseJson(value);
    if (kind === 'network') {
      const nextNet: NetworkState = {
        connected: !!data.connected,
        type: (data.type as NetworkState['type']) || 'unknown',
        metered: !!data.metered,
      };
      setNetworkState((prev) => {
        if (prev.connected && !nextNet.connected) ui.onConnectionLost?.();
        if (!prev.connected && nextNet.connected) {
          ui.onConnectionRestored?.();
          if (retryPolicy?.enabled && retryPolicy.retryOnReconnect && lastPlaybackRef.current.state === 'error') {
            retry();
          } else if (networkPolicy?.resumeOnReconnect && !player.paused) {
            player.play();
          }
        }
        return nextNet;
      });
      ui.onNetworkChange?.(nextNet);
      if (networkPolicy?.pauseOnCellular && nextNet.type === 'cellular' && !player.paused) {
        player.pause();
      }
      return;
    }
    if (kind === 'audio_route') {
      ui.onAudioRouteChange?.({
        type: (data.type as AudioRouteInfo['type']) || 'unknown',
        name: typeof data.name === 'string' ? data.name : undefined,
      });
      return;
    }
    if (kind === 'loop_start' || kind === 'loop_complete') {
      const info: LoopEvent = {
        mode: (data.mode as RepeatMode) || loopController.mode,
        range:
          typeof data.start === 'number' && typeof data.end === 'number' && data.start >= 0 && data.end > data.start
            ? { start: data.start, end: data.end }
            : undefined,
        iteration: typeof data.iteration === 'number' ? data.iteration : 0,
        maxCount: loopController.maxCount,
      };
      setLoopCount(info.iteration);
      if (kind === 'loop_start') ui.onLoopStart?.(info);
      else ui.onLoopComplete?.(info);
      return;
    }
    if (kind === 'frame_extracted') {
      const uri = typeof data.uri === 'string' ? data.uri : '';
      if (frameResolverRef.current) {
        const resolver = frameResolverRef.current;
        frameResolverRef.current = null;
        resolver(uri);
      }
    }
  };

  const handleCastPress = async () => {
    if (!casting?.enabled) return;
    if (Platform.OS === 'ios' && !casting.adapter) {
      const check = canCastSource(activeSource, casting, secPolicy, 'airplay');
      if (!check.allowed) {
        ui.onCastError?.(check.reason);
        return;
      }
      sendCommand('openAirPlayPicker');
      return;
    }
    const adapter = casting.adapter;
    if (!adapter) return;
    if (castConnected) {
      await adapter.stopCasting();
      return;
    }
    const check = canCastSource(activeSource, casting, secPolicy, adapter.kind);
    if (!check.allowed) {
      ui.onCastError?.(check.reason);
      return;
    }
    try {
      const devices = (await adapter.getDevices?.()) ?? [];
      ui.onCastDeviceChange?.(devices);
      const req = sanitizeCastRequest({
        source: activeSource,
        title: effectiveTitle,
        position: lastPlaybackRef.current.position,
        autoplay: !player.paused,
        subtitles: effectiveSubtitles?.tracks,
      });
      await adapter.startCasting(req);
    } catch (err) {
      ui.onCastError?.(err);
    }
  };

  const [brightnessLevel] = useState(() => new Animated.Value(options.brightness));
  useLayoutEffect(() => {
    brightnessLevel.setValue(options.brightness);
  }, [brightnessLevel, options.brightness, baseConfig]);
  const dimOpacity = useMemo(() =>
    brightnessLevel.interpolate({inputRange: [0, 1], outputRange: [0.92, 0]}), [brightnessLevel]);
  const progressIntervalMs = (analytics?.progressInterval ?? 1) * 1000;
  const prefs = JSON.stringify({
    ...options,
    brightness: undefined,
    muted,
    preferredAudioLanguage: preferredAudioLang,
    quality: networkTarget.maxHeight,
    minHeight: networkTarget.minHeight,
    maxBitrate: networkTarget.maxBitrate,
    progressIntervalMs,
  });
  const securityJson = JSON.stringify(secPolicy);
  const inAndroidPip = pip && Platform.OS === 'android';
  const fallbackBack = full && ui.onFullscreenChange ? () => ui.onFullscreenChange?.(false) : ui.onBack;
  const activeCues = useMemo(
    () =>
      effectiveSubtitles?.enabled && selectedExtSubId
        ? activeCuesAt(externalSubCues, event.position, subtitleOffset)
        : [],
    [effectiveSubtitles?.enabled, selectedExtSubId, externalSubCues, event.position, subtitleOffset]
  );

  return (
    <View
      style={[
        { backgroundColor: ui.theme?.background ?? palette.background, overflow: 'hidden' },
        !ui.fullscreen &&
          !inAndroidPip &&
          StyleSheet.flatten(style)?.height === undefined && { aspectRatio: 16 / 9 },
        style,
      ]}
      onLayout={({ nativeEvent: { layout } }) =>
        resize({ width: layout.width, height: layout.height })
      }
    >
      <NativePlayer
        key={revision}
        style={StyleSheet.absoluteFill}
        configuration={seekSync.source.configuration}
        preferences={prefs}
        lifecycle={JSON.stringify({ ...lifecycle, title: effectiveTitle ?? '' })}
        security={securityJson}
        bufferConfig={bufferJson}
        repeatConfig={repeatJson}
        preloadConfiguration={preloadJson}
        pipRequest={request}
        commandRequest={commandRequest}
        onLifecycle={({ nativeEvent: { event: kind, value } }) => {
          if (kind === 'pip') {
            const active = value === 'true';
            skipRotation.current = true;
            pipState(active);
            onPipChange?.(active);
            analyticsEngine.trackCustom('pip_change', { active });
          } else if (kind === 'error') onLifecycleError?.(value);
          else if (kind === 'transport') {
            if (value === 'play') player.play();
            if (value === 'pause') player.pause();
          }
        }}
        onSecurity={({ nativeEvent: { event: kind, value } }) => {
          handleNativeSecurity(kind, value);
        }}
        onTracks={({ nativeEvent: { tracks: rawTracks } }) => {
          if (!rawTracks) return;
          const parsed = JSON.parse(rawTracks) as Tracks;
          report((prev) => {
            const updated = { ...prev, tracks: parsed };
            lastPlaybackRef.current = updated;
            return updated;
          });
          ui.onAudioTracksAvailable?.(parsed.audio ?? []);
        }}
        onPhase6={({ nativeEvent: { event: kind, value } }) => {
          handlePhase6NativeEvent(kind, value);
        }}
        paused={player.paused}
        speed={player.speed}
        controls={controls === 'native' && !securityBlock.shouldObscure}
        seekRequest={seekSync.session.request}
        onPlayback={({ nativeEvent: n }) => {
          if (!seekSync.accept(n)) return;
          const prev = lastPlaybackRef.current;
          const isLive = !!n.isLive;
          const toleranceSec = (liveConfig?.liveEdgeToleranceMs ?? 5000) / 1000;
          const nextLive: LiveState = {
            isLive,
            seekableStart: n.seekableStart || 0,
            seekableEnd: n.seekableEnd || 0,
            latencyMs: n.liveLatencyMs >= 0 ? n.liveLatencyMs : null,
            atLiveEdge: isLive && (n.liveLatencyMs >= 0 ? n.liveLatencyMs / 1000 <= toleranceSec : n.seekableEnd - n.position <= toleranceSec),
          };
          setLiveState(nextLive);

          const next: Playback = {
            state: n.state,
            position: n.position,
            duration: n.duration,
            error: n.error,
            buffered: n.buffered,
            tracks: n.tracks ? (JSON.parse(n.tracks) as Tracks) : prev.tracks,
            live: nextLive,
            stats: {
              startupLatencyMs: n.startupLatencyMs >= 0 ? n.startupLatencyMs : null,
              averageBitrate: n.bitrate > 0 ? n.bitrate : null,
              currentWidth: n.videoWidth > 0 ? n.videoWidth : null,
              currentHeight: n.videoHeight > 0 ? n.videoHeight : null,
              droppedFrames: n.droppedFrames >= 0 ? n.droppedFrames : null,
            },
          };

          lastPlaybackRef.current = next;
          report(next);
          onPlayback?.(next);

          if (n.bitrate > 0) ui.onBandwidthUpdate?.(n.bitrate);
          analyticsEngine.onNativeStats({
            startupLatencyMs: n.startupLatencyMs >= 0 ? n.startupLatencyMs : null,
            averageBitrate: n.bitrate > 0 ? n.bitrate : null,
            currentWidth: n.videoWidth > 0 ? n.videoWidth : null,
            currentHeight: n.videoHeight > 0 ? n.videoHeight : null,
            droppedFrames: n.droppedFrames >= 0 ? n.droppedFrames : null,
          });

          if (n.state === 'playing') {
            attemptedAuthRefresh.current = false;
            if (prev.state !== 'playing') {
              analyticsEngine.onReadyOrPlaying(true, n.position, n.duration, isLive);
              if (seekSync.session.request) pendingRecoverySeek.current = null;
              if (pendingRecoverySeek.current !== null) {
                const target = pendingRecoverySeek.current;
                pendingRecoverySeek.current = null;
                player.seekTo(target);
                ui.onRecovery?.({ position: target });
              }
              if (retryCoordinator.retryCount > 0) {
                ui.onRetrySuccess?.({ attempt: retryCoordinator.retryCount });
                retryCoordinator.reset();
              }
            } else {
              analyticsEngine.onProgress(n.position, n.duration, isLive);
            }
            if (
              resumePlayback?.enabled &&
              progressManager.shouldAutoSave(resumePlayback.saveInterval ?? 10)
            ) {
              void progressManager
                .save(
                  resumePlayback,
                  n.position,
                  n.duration,
                  analyticsEngine.getSnapshot().watchedRanges
                )
                .then((saved) => saved && ui.onProgressSaved?.(saved))
                .catch((err) => ui.onProgressStorageError?.(err));
            }
          } else if (n.state === 'paused' && prev.state === 'playing') {
            analyticsEngine.onPause(n.position);
            if (resumePlayback?.enabled) {
              void progressManager
                .save(
                  resumePlayback,
                  n.position,
                  n.duration,
                  analyticsEngine.getSnapshot().watchedRanges
                )
                .then((saved) => saved && ui.onProgressSaved?.(saved))
                .catch((err) => ui.onProgressStorageError?.(err));
            }
          } else if (n.state === 'buffering' && prev.state !== 'buffering') {
            analyticsEngine.onBufferingStart(n.position);
          } else if (n.state === 'ready' && prev.state !== 'ready') {
            analyticsEngine.onReadyOrPlaying(!player.paused, n.position, n.duration, isLive);
          } else if (n.state === 'ended' && prev.state !== 'ended') {
            analyticsEngine.onEnded(n.position, n.duration);
            if (resumePlayback?.enabled) {
              void progressManager
                .save(
                  resumePlayback,
                  n.duration || n.position,
                  n.duration,
                  analyticsEngine.getSnapshot().watchedRanges
                )
                .then((saved) => {
                  if (saved) {
                    ui.onProgressSaved?.(saved);
                    if (saved.completed) ui.onVideoCompleted?.(saved);
                  }
                })
                .catch((err) => ui.onProgressStorageError?.(err));
            }
            if (playlist) {
              playlist.startAutoplayCountdown();
            }
          } else if (n.state === 'error' && prev.state !== 'error') {
            const structured = classifyNativeError(n.error, Platform.OS === 'ios' ? 'ios' : 'android', {
              mediaId,
              httpStatus: n.httpStatus || undefined,
              retryCount: retryCoordinator.retryCount,
            });
            analyticsEngine.onError(structured.code, structured.category);
            ui.onError?.(structured);

            if (structured.category === 'AUTHENTICATION' && tokenProvider && !attemptedAuthRefresh.current) {
              attemptedAuthRefresh.current = true;
              void runTokenRefresh('AUTHORIZATION_FAILED');
            } else if (structured.category === 'LICENSE_EXPIRED') {
              ui.onLicenseRenewalRequired?.();
            } else if (retryCoordinator.shouldSchedule(structured, retryPolicy)) {
              const scheduled = retryCoordinator.schedule(retryPolicy!, (attempt) => {
                analyticsEngine.onRetry(attempt);
                if (retryPolicy?.resumePosition !== false && n.position > 0) {
                  pendingRecoverySeek.current = n.position;
                }
                bump((v) => v + 1);
                player.play();
              });
              if (scheduled) {
                ui.onRetry?.({ ...scheduled, error: structured });
              }
            } else if (retryPolicy?.enabled) {
              ui.onRetryExhausted?.(structured);
              if (playlist && playlist.onFailure === 'skip') {
                playlist.next();
              }
            }
          }
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, {
          backgroundColor: palette.background,
          opacity: dimOpacity,
        }]}
      />
      {!inAndroidPip && !securityBlock.shouldObscure && (
        <WatermarkLayer
          watermarks={watermarks}
          legacyWatermark={ui.watermark}
          width={size.width}
          height={size.height}
          insets={full ? activeInsets : undefined}
          hasControls={controls !== false}
        />
      )}
      {!inAndroidPip && !securityBlock.shouldObscure && activeCues.length > 0 && (
        <SubtitleRenderer
          cues={activeCues}
          style={subtitleStyle}
          controlsVisible={controlsVisible}
          insets={full ? activeInsets : undefined}
        />
      )}
      {lifecycle.immersive && !pip && <StatusBar hidden />}
      {controls === true && !inAndroidPip && !securityBlock.blocked && size.width > 0 && (
        <Overlay
          {...ui}
          {...size}
          title={effectiveTitle}
          chapters={effectiveChapters}
          onSeek={(from, to) => analyticsEngine.onSeek(from, to)}
          onControlsVisibilityChange={setControlsVisible}
          thumbnails={effectiveThumbnails}
          scrubThumbnail={scrubThumbnail}
          scrubLoading={scrubLoading}
          onScrubThumbnail={(t) => {
            if (!effectiveThumbnails?.enabled) return;
            setScrubLoading(true);
            void thumbnailManager
              .resolveAt(t)
              .then((res) => {
                setScrubThumbnail(res);
                if (res) ui.onThumbnailLoad?.({ time: t, thumbnail: res });
              })
              .catch((err) => ui.onThumbnailError?.(err))
              .finally(() => setScrubLoading(false));
          }}
          loopRange={loopUiRange}
          loopCount={loopCount}
          live={liveState}
          liveConfig={liveConfig}
          onGoLive={() => sendCommand('seekToLiveEdge')}
          playlistControls={
            playlist
              ? {
                  hasPrevious: playlist.items.length > 1,
                  hasNext: playlist.items.length > 1,
                  onPrevious: () => playlist.previous(),
                  onNext: () => playlist.next(),
                  onOpenPlaylist: () => setPlaylistOpen(true),
                }
              : undefined
          }
          castingButton={
            casting?.enabled && casting.showCastButton !== false
              ? {
                  show: true,
                  connected: castConnected,
                  onPress: () => void handleCastPress(),
                }
              : undefined
          }
          externalSubtitles={effectiveSubtitles?.enabled ? effectiveSubtitles.tracks : undefined}
          selectedExternalSubtitleId={selectedExtSubId}
          onSelectExternalSubtitle={(id) => {
            setSelectedExtSubId(id);
            ui.onSubtitleChange?.(id || null);
          }}
          slots={{
            renderLoading: ui.renderLoading,
            renderBuffering: ui.renderBuffering,
            renderError: ui.renderError,
            renderReplay: ui.renderReplay,
            renderChapter: ui.renderChapter,
          }}
          onPictureInPicture={
            ui.onPictureInPicture ??
            (lifecycle.pip ? () => requestPip((v) => String(Number(v) + 1)) : undefined)
          }
          insets={activeInsets}
          player={player}
          event={event}
          seekSource={seekSync.source.id}
          pendingSeek={seekSync.session.pending}
          brightnessLevel={brightnessLevel}
          progressIntervalMs={progressIntervalMs}
          options={options}
          update={(patch) => set((v) => ({ ...v, ...patch }))}
          retry={retry}
        />
      )}
      {resumePrompt && !securityBlock.blocked && (
        <ResumeDialog
          progress={resumePrompt}
          renderCustom={resumePlayback?.renderResumeDialog}
          theme={ui.theme}
          onStartOver={() => {
            setResumePrompt(null);
            player.seekTo(0);
            player.play();
          }}
          onResume={() => {
            const target = resumePrompt.position;
            setResumePrompt(null);
            player.seekTo(target);
            player.play();
            ui.onProgressRestored?.(resumePrompt);
          }}
        />
      )}
      {playlist && playlist.countdown !== null && playlist.nextItem && !securityBlock.blocked && (
        <AutoplayCountdown
          nextItem={playlist.nextItem}
          secondsRemaining={playlist.countdown}
          renderCustom={ui.renderAutoplayCountdown}
          theme={ui.theme}
          onCancel={() => playlist.cancelAutoplay()}
          onPlayNow={() => playlist.next()}
        />
      )}
      {playlist && (
        <PlaylistPanel
          visible={playlistOpen}
          items={playlist.items}
          currentIndex={playlist.currentIndex}
          shuffle={playlist.shuffle}
          repeatMode={playlist.repeatMode}
          wide={size.width >= 580 && size.width > size.height}
          insets={activeInsets}
          theme={ui.theme}
          renderIcon={ui.renderIcon}
          onSelect={(idx) => playlist.playAt(idx)}
          onToggleShuffle={() => playlist.toggleShuffle()}
          onCycleRepeat={() => {
            const next =
              playlist.repeatMode === 'off'
                ? 'all'
                : playlist.repeatMode === 'all'
                ? 'one'
                : 'off';
            playlist.setRepeatMode(next);
          }}
          onClose={() => setPlaylistOpen(false)}
        />
      )}
      {securityBlock.blocked && !inAndroidPip && (
        <SecurityFallback
          reason={securityBlock.reason}
          message={securityBlock.message}
          canRetry={
            securityBlock.reason !== 'license_expired' || !!licenseOptions?.onRenewLicense
          }
          retry={retrySecurity}
          busy={retryingSecurity}
          theme={ui.theme}
          renderIcon={ui.renderIcon}
          renderFallback={security?.renderFallback}
          onBack={fallbackBack}
          insets={full ? activeInsets : undefined}
        />
      )}
    </View>
  );
}

export { configuration as validateSource } from './source';
export * from './downloads';
