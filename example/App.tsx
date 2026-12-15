import React, {useState} from 'react';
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
  type Source,
} from '@dhruv_codess/react-native-vidflow';

export default function App() {
  const player = useVidFlowPlayer();
  const [full, fullscreen] = useState(false);
  const [inPip, setInPip] = useState(false);
  const [pip, setPip] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [audio, setAudio] = useState(false);
  const [rotate, setRotate] = useState(false);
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
            {setting('Picture in picture', pip, setPip)}
            {pip && setting('Enter PiP on Home', automatic, setAutomatic)}
            {setting('Background audio', audio, setAudio)}
            {setting('Fullscreen on rotation', rotate, setRotate)}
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
});
