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
  useVidFlowPlaylist,
  useVidFlowProgress,
  useVidFlowAnalytics,
  validateSource,
  type BufferProfile,
  type Playback,
  type PlaylistItem,
  type SecurityAction,
  type Source,
  type WatermarkConfig,
  type WatermarkMode,
} from '@dhruv_codess/react-native-vidflow';

const SAMPLE_BADGE_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAH0lEQVR42mNkoBAwUqifYdQAhtEwGg2jYTRQGwAAAH4AAf8f7b8AAAAASUVORK5CYII=';

export default function App() {
  const player = useVidFlowPlayer();
  const [full, fullscreen] = useState(false);
  const [inPip, setInPip] = useState(false);
  const [pip, setPip] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [audioBg, setAudioBg] = useState(false);
  const [rotate, setRotate] = useState(false);

  // 1-2. Source & optional DRM inputs (developer-supplied only)
  const [uri, setUri] = useState('');
  const [type, setType] = useState<'dash' | 'mp4' | 'hls'>('hls');
  const [drmEnabled, setDrmEnabled] = useState(false);
  const [licenseUrl, setLicenseUrl] = useState('');
  const [drmToken, setDrmToken] = useState('');
  const [source, setSource] = useState<Source>();

  // 5. Playlist mode
  const [usePlaylistMode, setUsePlaylistMode] = useState(false);
  const [playlistItems, setPlaylistItems] = useState<PlaylistItem[]>([]);
  const playlist = useVidFlowPlaylist({
    items: playlistItems,
    autoplay: true,
    autoplayCountdown: 5,
    preloadNext: true,
  });

  // 6. A-B repeat
  const [loopStatus, setLoopStatus] = useState('Off');

  // 7. Thumbnails
  const [thumbsEnabled, setThumbsEnabled] = useState(false);
  const [thumbMode, setThumbMode] = useState<'resolver' | 'native'>('resolver');

  // 8. External subtitles
  const [extSubsEnabled, setExtSubsEnabled] = useState(false);
  const [subOffset, setSubOffset] = useState(0);

  // 9. Audio
  const [muted, setMuted] = useState(false);
  const [preferredLang, setPreferredLang] = useState('en');

  // 10. Network & 8. Buffer
  const [netPolicyEnabled, setNetPolicyEnabled] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [pauseOnCell, setPauseOnCell] = useState(false);
  const [bufferProfile, setBufferProfile] = useState<BufferProfile>('balanced');

  // 11. Recovery
  const [retryEnabled, setRetryEnabled] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  // 12. Watch history
  const mediaId = source?.type === 'offline' ? source.videoId : 'playground-media';
  const [resumeEnabled, setResumeEnabled] = useState(true);
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const progressHook = useVidFlowProgress(mediaId);

  // 13. Live & 14. Analytics & 15. Casting
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const analyticsHook = useVidFlowAnalytics(player, 1000);
  const [castingEnabled, setCastingEnabled] = useState(false);

  // 16. Security & Watermarking
  const [preventScreenshots, setPreventScreenshots] = useState(false);
  const [preventScreenRecording, setPreventScreenRecording] = useState(false);
  const [protectAppSwitcher, setProtectAppSwitcher] = useState(false);
  const [allowExternalDisplay, setAllowExternalDisplay] = useState(true);
  const [allowAirPlay, setAllowAirPlay] = useState(true);
  const [captureAction, setCaptureAction] = useState<SecurityAction>('pause');
  const [textWatermark, setTextWatermark] = useState(false);
  const [watermarkMode, setWatermarkMode] = useState<WatermarkMode>('floating');
  const [imageWatermark, setImageWatermark] = useState(false);
  const [componentWatermark, setComponentWatermark] = useState(false);

  // 17. Diagnostics
  const [event, report] = useState<Playback>();
  const [message, setMessage] = useState('');
  const [logs, setLogs] = useState<string[]>([]);
  const [netLabel, setNetLabel] = useState('unknown');
  const appendLog = (entry: string) =>
    setLogs(prev => [`${new Date().toLocaleTimeString()} ${entry}`, ...prev].slice(0, 20));

  const expanded = full || (Platform.OS === 'android' && inPip);
  const setting = (label: string, value: boolean, change: (v: boolean) => void) => (
    <View style={[s.row, {alignItems: 'center', justifyContent: 'space-between'}]}>
      <Text style={s.label}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={change} />
    </View>
  );
  const button = (title: string, action: () => void, active = false) => (
    <Pressable key={title} onPress={action} style={[s.button, active && s.active]}>
      <Text style={s.label}>{title}</Text>
    </Pressable>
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

  function buildEnteredSource(): Source {
    const cleanUri = uri.trim();
    const drm =
      drmEnabled && licenseUrl.trim() && drmToken.trim()
        ? {
            type: Platform.OS === 'ios' ? ('fairplay' as const) : ('widevine' as const),
            licenseUrl: licenseUrl.trim(),
            token: drmToken.trim(),
          }
        : undefined;
    const next: Source = {uri: cleanUri, type, ...(drm ? {drm} : {})};
    validateSource(next, Platform.OS);
    return next;
  }

  function load() {
    try {
      const next = buildEnteredSource();
      setSource(next);
      setUsePlaylistMode(false);
      report(undefined);
      setMessage('');
      setRetryCount(0);
      appendLog(`Loaded ${next.type} stream`);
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
        text: 'Session Watermark',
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

  const sharedPlayerProps = {
    controls: true as const,
    title: source?.type === 'offline' ? 'Offline video' : 'VidFlow Playground',
    fullscreen: full,
    pictureInPicture: {enabled: pip, autoEnter: automatic},
    backgroundPlayback: {enabled: audioBg},
    fullscreenOptions: {autoRotate: rotate, immersive: true, orientation: 'auto' as const},
    thumbnails: thumbsEnabled
      ? {
          enabled: true,
          type: thumbMode,
          width: 150,
          height: 84,
          getThumbnail: async () => ({uri: SAMPLE_BADGE_URI}),
        }
      : undefined,
    subtitles: extSubsEnabled
      ? {
          enabled: true,
          offsetSeconds: subOffset,
          tracks: [],
        }
      : undefined,
    audio: {
      muted,
      preferredLanguage: preferredLang,
      rememberSelection: true,
    },
    networkPolicy: {
      enabled: netPolicyEnabled,
      dataSaver,
      pauseOnCellular: pauseOnCell,
      wifiMaxHeight: 1080,
      cellularMaxHeight: 480,
      resumeOnReconnect: true,
    },
    bufferConfig: {profile: bufferProfile},
    retryPolicy: {
      enabled: retryEnabled,
      maxRetries: 3,
      resumePosition: true,
      retryOnReconnect: true,
    },
    resumePlayback: {
      enabled: resumeEnabled,
      mediaId,
      autoResume: !showResumePrompt,
      showPrompt: showResumePrompt,
      saveInterval: 10,
    },
    analytics: {
      enabled: analyticsEnabled,
      mediaId,
      milestones: [25, 50, 75, 100],
      onEvent: (ev: {type: string}) => appendLog(`Analytics: ${ev.type}`),
    },
    live: {enabled: liveEnabled, showLiveIndicator: true, showGoLiveButton: true},
    casting: {enabled: castingEnabled, allowAirPlay: true, showCastButton: true},
    security: {
      preventScreenshots,
      preventScreenRecording,
      protectAppSwitcher,
      allowExternalDisplay,
      allowAirPlay,
      captureAction,
    },
    watermarks,
    onNetworkChange: (n: {type: string; connected: boolean}) =>
      setNetLabel(`${n.type}${n.connected ? '' : ' (offline)'}`),
    onRetry: (info: {attempt: number}) => {
      setRetryCount(info.attempt);
      appendLog(`Retry attempt #${info.attempt}`);
    },
    onError: (err: {category: string; code: string}) =>
      appendLog(`Error [${err.category}] ${err.code}`),
    onScreenCaptureChange: (e: {captured: boolean}) =>
      appendLog(`Capture: ${e.captured ? 'active' : 'stopped'}`),
    onScreenshotDetected: () => appendLog('Screenshot detected'),
    onSecurityViolation: (e: {type: string; active: boolean}) =>
      appendLog(`Security [${e.type}]: ${e.active ? 'blocked' : 'cleared'}`),
    onPipChange: setInPip,
    onLifecycleError: setMessage,
    onFullscreenChange: fullscreen,
    onBack: () => {
      setSource(undefined);
      setUsePlaylistMode(false);
      player.pause();
      report(undefined);
    },
    style: StyleSheet.absoluteFill,
    player,
    onPlayback: report,
  };

  const pos = event?.position || 0;
  const activeMedia = usePlaylistMode ? playlist.items.length > 0 : !!source;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.page} edges={expanded ? [] : ['top', 'bottom']}>
        <StatusBar hidden={expanded} barStyle="light-content" />
        <View style={expanded ? s.full : s.screen}>
          {activeMedia ? (
            usePlaylistMode ? (
              <VidFlowPlayer {...sharedPlayerProps} playlist={playlist} />
            ) : (
              <VidFlowPlayer {...sharedPlayerProps} source={source!} />
            )
          ) : (
            <Text style={s.label}>Load an HTTPS stream to begin</Text>
          )}
        </View>
        {!expanded && (
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {/* 17. Diagnostics summary */}
            <Text style={s.section}>Playback & Diagnostics</Text>
            <Text style={s.small}>
              State: {event?.error || event?.state || 'Idle'} | {Math.floor(pos)}s /{' '}
              {Math.floor(event?.duration || 0)}s | Buf: {Math.floor(event?.buffered || 0)}s
            </Text>
            <Text style={s.small}>
              Net: {netLabel} | Retries: {retryCount} | Res:{' '}
              {event?.stats?.currentHeight ? `${event.stats.currentHeight}p` : 'Auto'}
            </Text>

            {/* 1 & 2. Basic & DRM playback */}
            <Text style={s.section}>1-2. Source & DRM</Text>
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
            {setting('Enable DRM credentials', drmEnabled, setDrmEnabled)}
            {drmEnabled && (
              <>
                <TextInput
                  value={licenseUrl}
                  onChangeText={setLicenseUrl}
                  autoCapitalize="none"
                  placeholder="https://license-endpoint"
                  placeholderTextColor={theme.secondary}
                  style={s.input}
                />
                <TextInput
                  value={drmToken}
                  onChangeText={setDrmToken}
                  autoCapitalize="none"
                  secureTextEntry
                  placeholder="Short-lived provider token"
                  placeholderTextColor={theme.secondary}
                  style={s.input}
                />
              </>
            )}
            <View style={s.row}>
              {button('Load stream', load, true)}
              {button('Add to playlist', () => {
                try {
                  const next = buildEnteredSource();
                  const item: PlaylistItem = {
                    id: `item_${playlist.items.length + 1}`,
                    title: `Stream ${playlist.items.length + 1}`,
                    source: next,
                  };
                  if (playlist.items.length === 0) {
                    setPlaylistItems([item]);
                  } else {
                    playlist.add(item);
                  }
                  setUsePlaylistMode(true);
                  player.play();
                  appendLog(`Added ${item.title} to playlist`);
                } catch (e) {
                  setMessage(String(e));
                }
              })}
            </View>

            {/* 3. Offline downloads */}
            <Text style={s.section}>3. Offline Downloads</Text>
            <Text style={s.small}>
              Status: {download.status || 'Empty'} {Math.round((download.progress || 0) * 100)}%
            </Text>
            <View style={s.row}>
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
                    setUsePlaylistMode(false);
                    report(undefined);
                    player.play();
                  },
                  true,
                )}
              {download.status &&
                button('Remove', () => {
                  if (source?.type === 'offline') {
                    player.pause();
                    setSource(undefined);
                  }
                  act(download.remove());
                })}
            </View>

            {/* 4. Controls & Lifecycle */}
            <Text style={s.section}>4. Lifecycle & Controls</Text>
            {setting('Picture in picture', pip, setPip)}
            {pip && setting('Enter PiP on Home', automatic, setAutomatic)}
            {setting('Background audio', audioBg, setAudioBg)}
            {setting('Fullscreen on rotation', rotate, setRotate)}

            {/* 5. Playlist */}
            <Text style={s.section}>5. Playlist ({playlist.items.length} items)</Text>
            <View style={s.row}>
              {button('Prev', () => playlist.previous())}
              {button('Next', () => playlist.next())}
              {button('Shuffle', () => playlist.toggleShuffle(), playlist.shuffle)}
            </View>

            {/* 6. A-B Repeat */}
            <Text style={s.section}>6. A-B Repeat ({loopStatus})</Text>
            <View style={s.row}>
              {button('Set A', () => {
                const res = player.setLoopStart();
                if (res.ok) setLoopStatus(`A=${Math.floor(res.value || 0)}s`);
              })}
              {button('Set B', () => {
                const res = player.setLoopEnd();
                setLoopStatus(
                  res.ok && res.value
                    ? `${Math.floor(res.value.start)}-${Math.floor(res.value.end)}s`
                    : res.ok
                    ? 'Active'
                    : res.reason,
                );
              })}
              {button('Clear', () => {
                player.clearLoop();
                setLoopStatus('Off');
              })}
            </View>

            {/* 7 & 8. Thumbnails & Subtitles */}
            <Text style={s.section}>7-8. Thumbnails & Subtitles</Text>
            {setting('Seek thumbnail previews', thumbsEnabled, setThumbsEnabled)}
            {thumbsEnabled && (
              <View style={s.row}>
                {(['resolver', 'native'] as const).map(m =>
                  button(`Thumb: ${m}`, () => setThumbMode(m), thumbMode === m),
                )}
              </View>
            )}
            {setting('External subtitles', extSubsEnabled, setExtSubsEnabled)}
            {extSubsEnabled && (
              <View style={s.row}>
                {button('Offset -0.5s', () => {
                  const next = subOffset - 0.5;
                  setSubOffset(next);
                  player.setSubtitleOffset(next);
                })}
                {button('Offset +0.5s', () => {
                  const next = subOffset + 0.5;
                  setSubOffset(next);
                  player.setSubtitleOffset(next);
                })}
              </View>
            )}

            {/* 9. Audio */}
            <Text style={s.section}>9. Audio</Text>
            {setting('Mute player', muted, m => {
              setMuted(m);
              if (m) player.mute();
              else player.unmute();
            })}
            <View style={s.row}>
              {(['en', 'hi', 'es'] as const).map(lang =>
                button(`Lang: ${lang}`, () => {
                  setPreferredLang(lang);
                  player.setPreferredAudioLanguage(lang);
                }, preferredLang === lang),
              )}
            </View>

            {/* 10 & 11. Network & Buffer & Recovery */}
            <Text style={s.section}>10-11. Network, Buffer & Recovery</Text>
            {setting('Network-aware quality', netPolicyEnabled, setNetPolicyEnabled)}
            {netPolicyEnabled && setting('Data saver (480p cap)', dataSaver, setDataSaver)}
            {netPolicyEnabled && setting('Pause on cellular', pauseOnCell, setPauseOnCell)}
            {setting('Automatic retry backoff', retryEnabled, setRetryEnabled)}
            <View style={s.row}>
              {(['balanced', 'low-latency', 'data-saving', 'high-stability'] as const).map(p =>
                button(p, () => setBufferProfile(p), bufferProfile === p),
              )}
            </View>

            {/* 12. Watch History */}
            <Text style={s.section}>12. Watch History & Resume</Text>
            {setting('Save & resume progress', resumeEnabled, setResumeEnabled)}
            {resumeEnabled && setting('Show resume dialog', showResumePrompt, setShowResumePrompt)}
            <Text style={s.small}>
              Saved position: {Math.floor(progressHook.lastPosition)}s | Completed:{' '}
              {progressHook.completed ? 'Yes' : 'No'}
            </Text>
            <View style={s.row}>
              {button('Save now', () => void player.saveProgress().then(() => progressHook.refresh()))}
              {button('Clear saved', () => void progressHook.clearProgress())}
            </View>

            {/* 13, 14, 15. Live, Analytics & Casting */}
            <Text style={s.section}>13-15. Live, Analytics & Casting</Text>
            {setting('Live indicator & Go Live', liveEnabled, setLiveEnabled)}
            {setting('Analytics engine', analyticsEnabled, setAnalyticsEnabled)}
            {setting('Casting / AirPlay button', castingEnabled, setCastingEnabled)}
            {analyticsEnabled && (
              <Text style={s.small}>
                Watch: {analyticsHook.watchTime.toFixed(1)}s | Unique:{' '}
                {analyticsHook.uniqueWatchTime.toFixed(1)}s (
                {analyticsHook.completionPercentage.toFixed(0)}%) | Rebuffers:{' '}
                {analyticsHook.rebufferCount} | Ranges: {analyticsHook.watchedRanges.length}
              </Text>
            )}

            {/* 16. Security & Watermarking */}
            <Text style={s.section}>16. Security & Watermarking</Text>
            {setting('Prevent screenshots', preventScreenshots, setPreventScreenshots)}
            {setting('Prevent screen recording', preventScreenRecording, setPreventScreenRecording)}
            {setting('Protect app switcher', protectAppSwitcher, setProtectAppSwitcher)}
            {setting('Allow external display', allowExternalDisplay, setAllowExternalDisplay)}
            {setting('Allow AirPlay', allowAirPlay, setAllowAirPlay)}
            <View style={s.row}>
              {(['pause', 'obscure', 'none'] as const).map(mode =>
                button(`Action: ${mode}`, () => setCaptureAction(mode), captureAction === mode),
              )}
            </View>
            {setting('Text watermark', textWatermark, setTextWatermark)}
            {textWatermark && (
              <View style={s.row}>
                {(['fixed', 'floating', 'tiled'] as const).map(mode =>
                  button(mode, () => setWatermarkMode(mode), watermarkMode === mode),
                )}
              </View>
            )}
            {setting('Image watermark', imageWatermark, setImageWatermark)}
            {setting('Component watermark', componentWatermark, setComponentWatermark)}

            {/* 17. Event Log */}
            <View style={[s.row, {justifyContent: 'space-between', alignItems: 'center'}]}>
              <Text style={s.section}>Event Log</Text>
              {button('Clear log', () => setLogs([]))}
            </View>
            <Text style={s.small}>{logs.join('\n') || 'No events recorded yet.'}</Text>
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
  body: {padding: 20, gap: 14},
  section: {color: theme.text, fontSize: 15, fontWeight: '700', marginTop: 6},
  small: {color: theme.secondary, fontSize: 13},
  screen: {
    aspectRatio: 16 / 9,
    maxHeight: '65%',
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {flexDirection: 'row', gap: 8, flexWrap: 'wrap'},
  button: {
    flexGrow: 1,
    padding: 12,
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
});
