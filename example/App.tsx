import React, {useMemo, useState} from 'react';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {
  Platform,
  BackHandler,
  StatusBar,
  Switch,
  ScrollView,
  Text,
  TextInput,
  Pressable,
  View,
  StyleSheet,
} from 'react-native';
import {
  VidFlowDownload,
  useVidFlowDownload,
  VidFlowPlayer,
  useVidFlowPlayer,
  validateSource,
  type Playback,
  type SecurityAction,
  type Source,
  type WatermarkConfig,
  type WatermarkMode,
} from '@dhruv_codess/react-native-vidflow';

// Tiny 16x16 white/blue PNG badge encoded inline so the playground needs no extra asset files.
const SAMPLE_BADGE_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAH0lEQVR42mNkoBAwUqifYdQAhtEwGg2jYTRQGwAAAH4AAf8f7b8AAAAASUVORK5CYII=';

export default function App() {
  const player = useVidFlowPlayer();
  const [full, fullscreen] = useState(false);
  const [inPip, setInPip] = useState(false);
  const [pip, setPip] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [audio, setAudio] = useState(false);
  const [rotate, setRotate] = useState(false);

  // Security configuration state (all disabled by default)
  const [preventScreenshots, setPreventScreenshots] = useState(false);
  const [preventScreenRecording, setPreventScreenRecording] = useState(false);
  const [protectAppSwitcher, setProtectAppSwitcher] = useState(false);
  const [allowExternalDisplay, setAllowExternalDisplay] = useState(true);
  const [allowAirPlay, setAllowAirPlay] = useState(true);
  const [captureAction, setCaptureAction] = useState<SecurityAction>('pause');
  const [customFallback, setCustomFallback] = useState(false);

  // Watermark configuration state
  const [textWatermark, setTextWatermark] = useState(false);
  const [watermarkMode, setWatermarkMode] = useState<WatermarkMode>('floating');
  const [imageWatermark, setImageWatermark] = useState(false);
  const [componentWatermark, setComponentWatermark] = useState(false);

  // License lifecycle demo state
  const [expiresAt, setExpiresAt] = useState<number | undefined>(undefined);
  const [autoRenew, setAutoRenew] = useState(false);
  const [securityLog, setSecurityLog] = useState('None');

  const expanded = full || (Platform.OS === 'android' && inPip);
  const setting = (label: string, value: boolean, change: (v: boolean) => void) => (
    <View style={[s.row, {alignItems: 'center', justifyContent: 'space-between'}]}>
      <Text style={s.label}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={change} />
    </View>
  );
  React.useEffect(() => {
    if (!full) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      fullscreen(false);
      return true;
    });
    return () => back.remove();
  }, [full]);
  const videoId = 'playground';
  const download = useVidFlowDownload(videoId);
  const act = (operation: Promise<void>) => {
    setMessage('');
    operation.catch(error => setMessage(String(error)));
  };
  const [uri, setUri] = useState('');
  const [type, setType] = useState<'dash' | 'mp4' | 'hls'>('hls');
  const [source, setSource] = useState<Source>();
  const [event, report] = useState<Playback>();
  const [message, setMessage] = useState('');
  const button = (title: string, action: () => void, active = false) => (
    <Pressable key={title} onPress={action} style={[s.button, active && s.active]}>
      <Text style={s.label}>{title}</Text>
    </Pressable>
  );
  function load() {
    try {
      const next = {uri: uri.trim(), type};
      validateSource(next, Platform.OS);
      setSource(next);
      report(undefined);
      setMessage('');
      player.play();
    } catch (e) {
      setMessage(String(e));
    }
  }

  const watermarks = useMemo<WatermarkConfig[]>(() => {
    const items: WatermarkConfig[] = [];
    if (textWatermark) {
      items.push({
        id: 'session-text',
        type: 'text',
        text: 'Session #4821',
        mode: watermarkMode,
        opacity: 0.35,
        fontSize: 14,
        color: '#FFFFFF',
        rotation: -18,
        interval: 6000,
        animated: true,
        position: 'bottom-left',
      });
    }
    if (imageWatermark) {
      items.push({
        id: 'logo-image',
        type: 'image',
        source: {uri: SAMPLE_BADGE_URI},
        position: 'top-right',
        opacity: 0.55,
        width: 32,
        height: 32,
      });
    }
    if (componentWatermark) {
      items.push({
        id: 'custom-badge',
        type: 'component',
        position: 'top-left',
        opacity: 0.7,
        width: 92,
        height: 26,
        render: () => (
          <View style={s.badge}>
            <Text style={s.badgeText}>PROTECTED</Text>
          </View>
        ),
      });
    }
    return items;
  }, [textWatermark, watermarkMode, imageWatermark, componentWatermark]);

  const pos = event?.position || 0;
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.page} edges={expanded ? [] : ['top', 'bottom']}>
        <StatusBar hidden={expanded} barStyle="light-content" />
        <View style={expanded ? s.full : s.screen}>
          {source ? (
            <VidFlowPlayer
              controls
              title={source.type === 'offline' ? 'Offline video' : 'VidFlow'}
              fullscreen={full}
              pictureInPicture={{enabled: pip, autoEnter: automatic}}
              backgroundPlayback={{enabled: audio}}
              fullscreenOptions={{autoRotate: rotate, immersive: true, orientation: 'auto'}}
              security={{
                preventScreenshots,
                preventScreenRecording,
                protectAppSwitcher,
                allowExternalDisplay,
                allowAirPlay,
                captureAction,
                renderFallback: customFallback
                  ? info => (
                      <View style={s.customFallback}>
                        <Text style={s.label}>Custom Fallback: {info.reason}</Text>
                        <Text style={s.small}>{info.message}</Text>
                        {info.canRetry && button('Resume', info.retry, true)}
                      </View>
                    )
                  : undefined,
              }}
              watermarks={watermarks}
              licenseOptions={{
                expirationWarningSeconds: 10,
                expiresAt,
                onRenewLicense: autoRenew
                  ? async () => {
                      setExpiresAt(Date.now() + 60_000);
                    }
                  : undefined,
              }}
              onScreenCaptureChange={e =>
                setSecurityLog(`Screen capture: ${e.captured ? 'ACTIVE' : 'stopped'}`)
              }
              onScreenshotDetected={e =>
                setSecurityLog(`Screenshot detected at ${new Date(e.timestamp).toLocaleTimeString()}`)
              }
              onExternalDisplayChange={e =>
                setSecurityLog(`External display (${e.type}): ${e.connected ? 'connected' : 'disconnected'}`)
              }
              onSecurityViolation={e =>
                setSecurityLog(`Violation [${e.type}]: ${e.active ? e.message : 'cleared'}`)
              }
              onLicenseExpiring={e =>
                setSecurityLog(`License expiring in ${e.remainingSeconds ?? '?'}s`)
              }
              onLicenseExpired={() => setSecurityLog('License expired')}
              onLicenseRenewed={() => setSecurityLog('License renewed')}
              onPipChange={setInPip}
              onLifecycleError={setMessage}
              onFullscreenChange={fullscreen}
              onBack={() => {
                setSource(undefined);
                player.pause();
                report(undefined);
              }}
              style={StyleSheet.absoluteFill}
              source={source}
              player={player}
              onPlayback={report}
            />
          ) : (
            <Text style={s.label}>Load an HTTPS stream to begin</Text>
          )}
        </View>
        {!expanded && (
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            <Text style={s.small}>
              {event?.error || event?.state || 'Idle'} {Math.floor(pos)}s /{' '}
              {Math.floor(event?.duration || 0)}s
            </Text>
            <Text style={s.small}>Security event: {securityLog}</Text>
            {setting('Picture in picture', pip, setPip)}
            {pip && setting('Enter PiP on Home', automatic, setAutomatic)}
            {setting('Background audio', audio, setAudio)}
            {setting('Fullscreen on rotation', rotate, setRotate)}

            <Text style={s.small}>Content security</Text>
            {setting('Prevent screenshots', preventScreenshots, setPreventScreenshots)}
            {setting('Prevent screen recording', preventScreenRecording, setPreventScreenRecording)}
            {setting('Protect app switcher', protectAppSwitcher, setProtectAppSwitcher)}
            {setting('Allow external display', allowExternalDisplay, setAllowExternalDisplay)}
            {setting('Allow AirPlay', allowAirPlay, setAllowAirPlay)}
            {setting('Custom fallback UI', customFallback, setCustomFallback)}
            <View style={s.row}>
              {(['pause', 'obscure', 'none'] as const).map(mode =>
                button(`Action: ${mode}`, () => setCaptureAction(mode), captureAction === mode),
              )}
            </View>

            <Text style={s.small}>Watermarking</Text>
            {setting('Text watermark', textWatermark, setTextWatermark)}
            {textWatermark && (
              <View style={s.row}>
                {(['fixed', 'floating', 'tiled'] as const).map(mode =>
                  button(mode, () => setWatermarkMode(mode), watermarkMode === mode),
                )}
              </View>
            )}
            {setting('Image watermark', imageWatermark, setImageWatermark)}
            {setting('Custom badge watermark', componentWatermark, setComponentWatermark)}

            <Text style={s.small}>DRM license lifecycle</Text>
            {setting('Auto-renew handler', autoRenew, setAutoRenew)}
            <View style={s.row}>
              {button(
                'Simulate 20s lease',
                () => {
                  setExpiresAt(Date.now() + 20_000);
                  setSecurityLog('Simulated 20s license started');
                },
                expiresAt !== undefined,
              )}
              {button('Clear lease', () => setExpiresAt(undefined))}
              {button('Offline license status', () =>
                VidFlowDownload.getLicenseStatus(videoId, 300)
                  .then(info =>
                    setSecurityLog(`Offline license: ${info.status} (${info.remainingSeconds ?? 'unknown'}s)`),
                  )
                  .catch(err => setMessage(String(err))),
              )}
            </View>

            <Text style={s.small}>Stream source</Text>
            <TextInput
              value={uri}
              onChangeText={setUri}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://…"
              placeholderTextColor={theme.secondary}
              style={s.input}
            />
            <View style={s.row}>
              {(['hls', 'dash', 'mp4'] as const).map(t =>
                button(t.toUpperCase(), () => setType(t), type === t),
              )}
            </View>
            {button('Load stream', load, true)}
            <Text style={s.small}>
              Offline / {download.status || 'Empty'} {Math.round((download.progress || 0) * 100)}%
            </Text>
            {!download.status &&
              button(
                'Download',
                () => act(VidFlowDownload.start({videoId, url: uri.trim(), type})),
                true,
              )}
            {download.status === 'completed' &&
              button(
                'Play offline',
                () => {
                  setSource({type: 'offline', videoId});
                  report(undefined);
                  player.play();
                },
                true,
              )}
            {(download.status === 'downloading' || download.status === 'queued') &&
              button('Pause download', () => act(download.pause()))}
            {download.status === 'paused' &&
              button('Resume download', () => act(download.resume()))}
            {download.status === 'failed' &&
              button('Retry', () => act(download.retry({videoId, url: uri.trim(), type})))}
            {download.status &&
              button('Remove download', () => {
                if (source?.type === 'offline') {
                  player.pause();
                  setSource(undefined);
                }
                act(download.remove());
              })}
            <Text style={s.label}>{message || (download.error ? String(download.error) : '')}</Text>
          </ScrollView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const theme = {
  background: '#000000',
  text: '#FFFFFF',
  secondary: '#A1A1AA',
  panel: '#15171D',
  accent: '#3B82F6',
};
const s = StyleSheet.create({
  full: {flex: 1, backgroundColor: theme.background},
  page: {flex: 1, backgroundColor: theme.background},
  body: {padding: 20, gap: 16},
  small: {color: theme.secondary, fontSize: 14},
  screen: {
    aspectRatio: 16 / 9,
    maxHeight: '65%',
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {flexDirection: 'row', gap: 8},
  button: {
    flexGrow: 1,
    padding: 13,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: theme.panel,
  },
  active: {backgroundColor: theme.accent},
  label: {color: theme.text, fontWeight: '600'},
  input: {color: theme.text, backgroundColor: theme.panel, padding: 14, borderRadius: 10},
  badge: {
    backgroundColor: 'rgba(59, 130, 246, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {color: '#FFFFFF', fontSize: 11, fontWeight: '700'},
  customFallback: {
    backgroundColor: theme.panel,
    padding: 16,
    borderRadius: 14,
    gap: 8,
    alignItems: 'center',
  },
});
