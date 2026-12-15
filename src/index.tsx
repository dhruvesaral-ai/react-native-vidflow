import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { palette } from './appearance';
import { Overlay, type ControlConfig } from './Overlay';
import { defaults, idle, type Playback } from './playback';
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
  type LicenseOptions,
  type SecurityConfig,
  type SecurityProps,
  type SecurityRuntimeState,
  type SecurityViolationType,
} from './security';
import { SecurityFallback } from './SecurityFallback';
import { WatermarkLayer } from './WatermarkLayer';
import type { WatermarkConfig } from './watermark';
import { VidFlowDownload } from './downloads';
import {
  View,
  StyleSheet,
  Platform,
  StatusBar,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import NativePlayer from './DhruvVidFlowNativeComponent';
import { configuration, type Source } from './source';

export type { LifecycleProps, FullscreenOptions } from './lifecycle';
export type { Source };
export type { Playback, Chapter, Tracks } from './playback';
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

export function useVidFlowPlayer() {
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [seekRequest, seek] = useState('');
  return useMemo(
    () => ({
      paused,
      speed,
      seekRequest,
      play: () => setPaused(false),
      pause: () => setPaused(true),
      setSpeed: (rate: number) => {
        if (!Number.isFinite(rate) || rate < 0.25 || rate > 3)
          throw RangeError('Speed outside 0.25–3');
        setSpeed(rate);
      },
      seekTo: (seconds: number) => {
        if (!Number.isFinite(seconds) || seconds < 0) throw RangeError('Invalid seek position');
        seek((old) => String(Number(old.split(':')[0]) + 1) + ':' + seconds);
      },
    }),
    [paused, speed, seekRequest]
  );
}

export type PlayerProps = ControlConfig &
  LifecycleProps &
  SecurityProps & {
    source: Source;
    player: ReturnType<typeof useVidFlowPlayer>;
    controls?: boolean | 'native';
    style?: StyleProp<ViewStyle>;
    watermarks?: WatermarkConfig[];
    onPlayback?: (event: Playback) => void;
  };

export function VidFlowPlayer(props: PlayerProps) {
  const config = configuration(props.source, Platform.OS);
  return <Session {...props} baseConfig={config} />;
}

function parseJson(raw: string): Record<string, unknown> {
  if (!raw || raw[0] !== '{') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function Session({
  player,
  controls = false,
  style,
  onPlayback,
  baseConfig,
  source,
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
  ...ui
}: PlayerProps & { baseConfig: string }) {
  const { pictureInPicture, backgroundPlayback, fullscreenOptions, onPipChange, onLifecycleError } =
    ui;
  const [pip, pipState] = useState(false);
  const [request, requestPip] = useState('');
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const lastLandscape = useRef(landscape);
  const full = !!ui.fullscreen;
  const lifecycle = policy({ pictureInPicture, backgroundPlayback, fullscreenOptions }, full);
  const skipRotation = useRef(false);

  const [sourceOverride, setSourceOverride] = useState<Source | undefined>(undefined);
  const activeSource = sourceOverride ?? source;
  const config = useMemo(
    () => (sourceOverride ? configuration(sourceOverride, Platform.OS) : baseConfig),
    [sourceOverride, baseConfig]
  );
  const videoId = activeSource.type === 'offline' ? activeSource.videoId : undefined;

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
  const [options, set] = useState(defaults);
  const [revision, bump] = useState(0);
  const [size, resize] = useState({ width: 0, height: 0 });
  const insets = React.useContext(SafeAreaInsetsContext);
  const activeInsets = ui.insets ?? insets ?? undefined;

  useEffect(() => {
    report(idle);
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
  }, [baseConfig, renewalGuard]);

  const attemptRenewal = useCallback(
    async (reason: 'expiring' | 'expired', force = false): Promise<boolean> => {
      const handler = licenseOptions?.onRenewLicense;
      if (!handler) return false;
      return renewalGuard.run(async () => {
        try {
          const result = await handler({ reason, videoId });
          if (activeSource.type === 'offline') {
            if (result && typeof result === 'object' && 'uri' in result) {
              await VidFlowDownload.renewLicense({
                videoId: activeSource.videoId,
                url: result.uri,
                type: result.type,
                drm: result.drm,
              });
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

  const retry = () => {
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

  const prefs = JSON.stringify(options);
  const securityJson = JSON.stringify(secPolicy);
  const inAndroidPip = pip && Platform.OS === 'android';
  const fallbackBack = full && ui.onFullscreenChange ? () => ui.onFullscreenChange?.(false) : ui.onBack;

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
        configuration={config}
        preferences={prefs}
        lifecycle={JSON.stringify({ ...lifecycle, title: ui.title ?? '' })}
        security={securityJson}
        pipRequest={request}
        onLifecycle={({ nativeEvent: { event: kind, value } }) => {
          if (kind === 'pip') {
            const active = value === 'true';
            skipRotation.current = true;
            pipState(active);
            onPipChange?.(active);
          } else if (kind === 'error') onLifecycleError?.(value);
          else if (kind === 'transport') {
            if (value === 'play') player.play();
            if (value === 'pause') player.pause();
          }
        }}
        onSecurity={({ nativeEvent: { event: kind, value } }) => {
          handleNativeSecurity(kind, value);
        }}
        paused={player.paused}
        speed={player.speed}
        controls={controls === 'native' && !securityBlock.shouldObscure}
        seekRequest={player.seekRequest}
        onPlayback={({ nativeEvent: n }) => {
          const next: Playback = {
            state: n.state,
            position: n.position,
            duration: n.duration,
            error: n.error,
            buffered: n.buffered,
            tracks: n.tracks ? JSON.parse(n.tracks) : undefined,
          };
          report(next);
          onPlayback?.(next);
        }}
      />
      {options.brightness < 1 && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.background, opacity: (1 - options.brightness) * 0.92 },
          ]}
        />
      )}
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
      {lifecycle.immersive && !pip && <StatusBar hidden />}
      {controls === true && !inAndroidPip && !securityBlock.blocked && size.width > 0 && (
        <Overlay
          {...ui}
          {...size}
          onPictureInPicture={
            ui.onPictureInPicture ??
            (lifecycle.pip ? () => requestPip((v) => String(Number(v) + 1)) : undefined)
          }
          insets={activeInsets}
          player={player}
          event={event}
          options={options}
          update={(patch) => set((v) => ({ ...v, ...patch }))}
          retry={retry}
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
