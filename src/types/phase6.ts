import type React from 'react';
import type { Chapter, Playback, Track, Tracks } from '../playback';
import type { OnlineSource, Source } from '../source';
import type { IconName, IconRenderer, PlayerTheme } from '../appearance';

// ============================================================================
// Common & Error Types (Modules 9, 15, 16)
// ============================================================================

export type VidFlowErrorCategory =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'HTTP'
  | 'MANIFEST'
  | 'SOURCE'
  | 'DECODER'
  | 'DRM'
  | 'LICENSE_EXPIRED'
  | 'AUTHENTICATION'
  | 'STORAGE'
  | 'UNSUPPORTED_FORMAT'
  | 'OFFLINE_CONTENT'
  | 'PERMISSION'
  | 'SECURITY_POLICY'
  | 'UNKNOWN';

export interface VidFlowError {
  code: string;
  category: VidFlowErrorCategory;
  message: string;
  recoverable: boolean;
  platform: 'android' | 'ios';
  nativeCode?: string;
  httpStatus?: number;
  retryCount?: number;
  mediaId?: string;
}

export type PlayerControlResult<T = void> =
  | { supported: true; ok: true; value?: T }
  | { supported: boolean; ok: false; reason: string };

// ============================================================================
// Module 1 — Thumbnail Seek Previews
// ============================================================================

export interface ThumbnailSpriteRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ThumbnailCue {
  startTime: number;
  endTime: number;
  uri: string;
  sprite?: ThumbnailSpriteRect;
}

export interface ResolvedThumbnail {
  uri: string;
  sprite?: ThumbnailSpriteRect;
  width?: number;
  height?: number;
}

export interface ThumbnailCacheAdapter {
  get(key: string): Promise<ResolvedThumbnail | null>;
  set(key: string, value: ResolvedThumbnail): Promise<void>;
  remove?(key: string): Promise<void>;
}

export interface ThumbnailProvider {
  getThumbnail(time: number, signal?: AbortSignal): Promise<ResolvedThumbnail | null>;
}

export interface ThumbnailsConfig {
  enabled?: boolean;
  type?: 'vtt' | 'sprite' | 'urls' | 'resolver' | 'local' | 'native';
  uri?: string;
  urls?: Array<{ time: number; uri: string }>;
  sprite?: {
    uri: string;
    columns: number;
    rows: number;
    tileWidth: number;
    tileHeight: number;
    intervalSeconds: number;
    totalFrames?: number;
  };
  getThumbnail?: (time: number, signal?: AbortSignal) => Promise<ResolvedThumbnail | null>;
  provider?: ThumbnailProvider;
  width?: number;
  height?: number;
  borderRadius?: number;
  preload?: boolean;
  cache?: boolean;
  maxCacheEntries?: number;
  diskCache?: ThumbnailCacheAdapter;
  formatTime?: (seconds: number) => string;
  renderThumbnail?: (info: {
    time: number;
    thumbnail: ResolvedThumbnail | null;
    loading: boolean;
    chapter?: Chapter;
  }) => React.ReactNode;
}

// ============================================================================
// Module 2 — A-B Repeat and Looping
// ============================================================================

export type RepeatMode = 'off' | 'one' | 'all' | 'range';

export interface RepeatConfig {
  mode?: RepeatMode;
  start?: number;
  end?: number;
  chapterIndex?: number;
  count?: number;
  minDuration?: number;
  pauseOnComplete?: boolean;
}

export interface LoopRange {
  start: number;
  end: number;
}

export interface LoopEvent {
  mode: RepeatMode;
  range?: LoopRange;
  iteration: number;
  maxCount?: number;
}

// ============================================================================
// Module 3 — Continue Watching & Resume Position
// ============================================================================

export interface WatchRange {
  start: number;
  end: number;
}

export interface WatchProgress {
  mediaId: string;
  accountId?: string;
  position: number;
  duration: number;
  percentage: number;
  completed: boolean;
  updatedAt: number;
  contentRevision?: string;
  watchedRanges?: WatchRange[];
}

export interface ProgressStorage {
  get(key: string): Promise<WatchProgress | null>;
  set(key: string, value: WatchProgress): Promise<void>;
  remove(key: string): Promise<void>;
  listKeys?(prefix?: string): Promise<string[]>;
}

export type ProgressStorageAdapter = ProgressStorage;

export type ConflictStrategy =
  | 'latest'
  | 'local'
  | 'remote'
  | 'maxPosition'
  | ((local: WatchProgress, remote: WatchProgress) => WatchProgress);

export interface ResumePlaybackConfig {
  enabled?: boolean;
  mediaId: string;
  accountId?: string;
  contentRevision?: string;
  autoResume?: boolean;
  showPrompt?: boolean;
  saveInterval?: number;
  minimumPosition?: number;
  completionThreshold?: number;
  storage?: ProgressStorage;
  remoteStorage?: ProgressStorage;
  conflictResolution?: ConflictStrategy;
  renderResumeDialog?: (info: {
    progress: WatchProgress;
    resume: () => void;
    startOver: () => void;
  }) => React.ReactNode;
}

// ============================================================================
// Module 4 — Playlist & Autoplay
// ============================================================================

export interface PlaylistItem {
  id: string;
  title?: string;
  description?: string;
  poster?: string;
  duration?: number;
  source?: Source;
  drm?: OnlineSource['drm'];
  subtitles?: SubtitlesConfig;
  thumbnails?: ThumbnailsConfig;
  chapters?: Chapter[];
  metadata?: Record<string, unknown>;
}

export type PlaylistSourceResolver = (
  item: PlaylistItem,
  signal?: AbortSignal
) => Promise<Source>;

export type PlaylistFailurePolicy = 'skip' | 'pause' | 'retry';

export interface PlaylistConfig {
  items: PlaylistItem[];
  initialIndex?: number;
  autoplay?: boolean;
  autoplayCountdown?: number;
  repeatMode?: 'off' | 'one' | 'all';
  shuffle?: boolean;
  preloadNext?: boolean;
  onFailure?: PlaylistFailurePolicy;
  resolveSource?: PlaylistSourceResolver;
  onPlaylistChange?: (items: PlaylistItem[], index: number) => void;
  onMediaItemChange?: (item: PlaylistItem | undefined, index: number) => void;
  onNextMediaItem?: (item: PlaylistItem | undefined, index: number) => void;
  onPreviousMediaItem?: (item: PlaylistItem | undefined, index: number) => void;
  onAutoplayStart?: (nextItem: PlaylistItem, countdownSeconds: number) => void;
  onAutoplayCancel?: (nextItem: PlaylistItem | undefined) => void;
  onPlaylistComplete?: () => void;
  onPlaylistError?: (error: { item?: PlaylistItem; message: string }) => void;
}

// ============================================================================
// Module 5 — External Subtitles & Captions
// ============================================================================

export interface SubtitleCue {
  id?: string;
  startTime: number;
  endTime: number;
  text: string;
}

export interface ExternalSubtitleTrack {
  id: string;
  title: string;
  language: string;
  type: 'vtt' | 'srt';
  uri: string;
  forced?: boolean;
  isDefault?: boolean;
}

export interface SubtitleStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  backgroundOpacity?: number;
  textOpacity?: number;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right' | 'auto';
  bottomOffset?: number;
  textShadowColor?: string;
  textShadowRadius?: number;
  outlineColor?: string;
  outlineWidth?: number;
  maxLines?: number;
  position?: 'bottom' | 'top';
}

export interface SubtitleProvider {
  loadTrack(track: ExternalSubtitleTrack, signal?: AbortSignal): Promise<SubtitleCue[]>;
}

export interface SubtitlesConfig {
  enabled?: boolean;
  defaultLanguage?: string;
  selectedTrackId?: string;
  rememberPreference?: boolean;
  offsetSeconds?: number;
  tracks?: ExternalSubtitleTrack[];
  style?: SubtitleStyle;
  provider?: SubtitleProvider;
}

// ============================================================================
// Module 6 — Advanced Audio Track Management
// ============================================================================

export interface RichTrack extends Track {
  language?: string;
  codec?: string;
  bitrate?: number;
  channelCount?: number;
  sampleRate?: number;
  selected?: boolean;
  isDefault?: boolean;
  role?: 'main' | 'description' | 'alternate' | string;
}

export interface AudioConfig {
  preferredLanguage?: string;
  rememberSelection?: boolean;
  muted?: boolean;
  volume?: number;
}

export interface AudioRouteInfo {
  type: 'speaker' | 'wired' | 'bluetooth' | 'airplay' | 'unknown';
  name?: string;
}

// ============================================================================
// Module 7 & 8 — Network Policy & Buffer Management
// ============================================================================

export type NetworkType = 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';

export interface NetworkState {
  connected: boolean;
  type: NetworkType;
  metered: boolean;
  estimatedBitrate?: number;
}

export interface NetworkPolicyAdapter {
  selectMaxHeight?(network: NetworkState, policy: NetworkPolicyConfig): number | undefined;
}

export interface NetworkPolicyConfig {
  enabled?: boolean;
  wifiMaxHeight?: number;
  cellularMaxHeight?: number;
  minHeight?: number;
  preferredStartHeight?: number;
  maxBitrate?: number;
  dataSaver?: boolean;
  pauseOnCellular?: boolean;
  confirmCellular?: boolean;
  resumeOnReconnect?: boolean;
  respectManualSelection?: boolean;
  adapter?: NetworkPolicyAdapter;
}

export type BufferProfile = 'balanced' | 'low-latency' | 'data-saving' | 'high-stability' | 'custom';

export interface BufferConfig {
  profile?: BufferProfile;
  minBufferMs?: number;
  maxBufferMs?: number;
  bufferForPlaybackMs?: number;
  bufferForPlaybackAfterRebufferMs?: number;
  backBufferMs?: number;
  preferredForwardBufferSeconds?: number;
  automaticallyWaitsToMinimizeStalling?: boolean;
}

// ============================================================================
// Module 9 & 10 — Retry & Token Refresh
// ============================================================================

export interface ErrorRecoveryAdapter {
  shouldRetry?(error: VidFlowError): boolean;
  resolveAlternateSource?(error: VidFlowError): Promise<Source | null>;
}

export interface RetryPolicyConfig {
  enabled?: boolean;
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  jitter?: boolean;
  resumePosition?: boolean;
  retryOnReconnect?: boolean;
  alternateSources?: Source[];
  adapter?: ErrorRecoveryAdapter;
}

export type TokenRefreshReason =
  | 'INITIAL_REQUEST'
  | 'TOKEN_EXPIRING'
  | 'TOKEN_EXPIRED'
  | 'AUTHORIZATION_FAILED'
  | 'LICENSE_RENEWAL'
  | 'SOURCE_EXPIRED';

export interface TokenRefreshResult {
  token?: string;
  expiresAt?: number;
  sourceUri?: string;
  licenseUrl?: string;
  certificateUrl?: string;
  contentId?: string;
}

export interface TokenProvider {
  refreshBeforeExpirySeconds?: number;
  timeoutMs?: number;
  getToken: (context: {
    mediaId?: string;
    reason: TokenRefreshReason;
    signal?: AbortSignal;
  }) => Promise<TokenRefreshResult>;
}

// ============================================================================
// Module 11 & 12 — Analytics & Watch-Time Tracking
// ============================================================================

export interface VidFlowAnalyticsEvent {
  id: string;
  sessionId: string;
  mediaId: string;
  type: string;
  timestamp: number;
  position: number;
  duration: number;
  playbackSpeed: number;
  platform: 'android' | 'ios';
  metadata?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

export interface AnalyticsAdapter {
  track(event: VidFlowAnalyticsEvent): void | Promise<void>;
  flush?(events: VidFlowAnalyticsEvent[]): void | Promise<void>;
}

export interface AnalyticsConfig {
  enabled?: boolean;
  mediaId?: string;
  milestones?: number[];
  progressInterval?: number;
  countBackgroundAudio?: boolean;
  batchSize?: number;
  maxQueueSize?: number;
  redactKeys?: string[];
  metadata?: Record<string, unknown>;
  adapter?: AnalyticsAdapter;
  onEvent?: (event: VidFlowAnalyticsEvent) => void | Promise<void>;
}

export interface PlaybackStats {
  startupLatencyMs: number | null;
  timeToFirstFrameMs: number | null;
  initialBufferingMs: number;
  bufferingDurationMs: number;
  rebufferCount: number;
  rebufferRatio: number;
  averageBitrate: number | null;
  currentWidth: number | null;
  currentHeight: number | null;
  droppedFrames: number | null;
}

export interface AnalyticsSnapshot {
  sessionId: string;
  mediaId: string;
  watchTime: number;
  contentWatchTime: number;
  uniqueWatchTime: number;
  rewatchedTime: number;
  completionPercentage: number;
  maxPositionReached: number;
  watchedRanges: WatchRange[];
  stats: PlaybackStats;
  playCount: number;
  pauseCount: number;
  seekCount: number;
  replayCount: number;
  errorCount: number;
  retryCount: number;
}

// ============================================================================
// Module 13 — Live Streaming Enhancements
// ============================================================================

export interface LiveConfig {
  enabled?: boolean;
  showLiveIndicator?: boolean;
  showGoLiveButton?: boolean;
  enableDvr?: boolean;
  targetLatencyMs?: number;
  liveEdgeToleranceMs?: number;
}

export interface LiveState {
  isLive: boolean;
  seekableStart: number;
  seekableEnd: number;
  latencyMs: number | null;
  atLiveEdge: boolean;
  ended?: boolean;
  waiting?: boolean;
}

// ============================================================================
// Module 14 — Chromecast & AirPlay
// ============================================================================

export interface CastDevice {
  id: string;
  name: string;
  type: 'chromecast' | 'airplay' | 'unknown';
}

export interface CastMediaRequest {
  source: Source;
  title?: string;
  position?: number;
  autoplay?: boolean;
  subtitles?: ExternalSubtitleTrack[];
}

export interface CastingAdapter {
  readonly kind: 'chromecast' | 'airplay';
  isAvailable(): Promise<boolean>;
  getDevices?(): Promise<CastDevice[]>;
  startCasting(request: CastMediaRequest): Promise<void>;
  stopCasting(): Promise<void>;
  play?(): Promise<void>;
  pause?(): Promise<void>;
  seekTo?(seconds: number): Promise<void>;
  setVolume?(volume: number): Promise<void>;
  subscribe?(
    listener: (event: {
      state: 'connecting' | 'connected' | 'disconnected' | 'error';
      device?: CastDevice;
      position?: number;
      error?: string;
    }) => void
  ): () => void;
}

export interface CastingConfig {
  enabled?: boolean;
  allowChromecast?: boolean;
  allowAirPlay?: boolean;
  showCastButton?: boolean;
  receiverAppId?: string;
  adapter?: CastingAdapter;
}

// ============================================================================
// Module 16 — UI Slot Customization
// ============================================================================

export interface PlayerSlotRenderers {
  renderLoading?: () => React.ReactNode;
  renderBuffering?: () => React.ReactNode;
  renderError?: (info: { error: VidFlowError | string; retry: () => void }) => React.ReactNode;
  renderReplay?: (info: { replay: () => void }) => React.ReactNode;
  renderChapter?: (info: { chapter: Chapter; active: boolean }) => React.ReactNode;
  renderNextVideo?: (info: { item: PlaylistItem; playNow: () => void }) => React.ReactNode;
  renderAutoplayCountdown?: (info: {
    item: PlaylistItem;
    secondsRemaining: number;
    cancel: () => void;
    playNow: () => void;
  }) => React.ReactNode;
  renderControls?: (info: {
    playback: Playback;
    paused: boolean;
    theme: PlayerTheme;
  }) => React.ReactNode;
}
