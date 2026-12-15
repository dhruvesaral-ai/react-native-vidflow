# Player API (`useVidFlowPlayer` & `VidFlowPlayer`)

## Controller hook

```ts
import { useVidFlowPlayer } from '@dhruv_codess/react-native-vidflow';

const player = useVidFlowPlayer();
```

### Playback & seeking
- `play()`, `pause()`, `togglePlayback()`, `stop()`, `replay()`
- `seekTo(seconds)`, `seekBy(deltaSeconds)`, `seekToPercentage(fraction)`
- `setSpeed(rate)` (`0.25` to `3.0`)

### Tracks & audio
- `setQuality(height)`, `setAutoQuality()`, `getAvailableQualities()`
- `setVolume(0..1)`, `mute()`, `unmute()`
- `getAudioTracks()`, `selectAudioTrack(trackId)`, `setPreferredAudioLanguage(lang)`
- `getSubtitleTracks()`, `selectSubtitle(trackId)`, `disableSubtitles()`, `setSubtitleOffset(seconds)`, `setSubtitleStyle(style)`

### Loop, live, progress, recovery & analytics
- `setLoopRange(start, end)`, `setLoopStart()`, `setLoopEnd()`, `clearLoop()`, `setRepeatMode(mode)`
- `seekToLiveEdge()`, `isAtLiveEdge()`, `getLiveLatency()`, `getSeekableRange()`
- `saveProgress()`, `getSavedProgress()`, `clearProgress()`, `resumeFromLastPosition()`
- `getCurrentPosition()`, `getDuration()`, `getBufferedPosition()`, `getPlaybackState()`, `getPlaybackStats()`
- `getAnalyticsSnapshot()`, `resetAnalytics()`, `flushAnalytics()`
- `retry()`, `cancelRetry()`, `release()`

### Fullscreen & Picture-in-Picture
- `enterFullscreen()`, `exitFullscreen()`, `toggleFullscreen()`
- `enterPictureInPicture()`, `exitPictureInPicture()`

> **Platform note:** Android does not provide a public OS API to programmatically exit Picture-in-Picture; `player.exitPictureInPicture()` returns `{ supported: false, ok: false, reason }` on Android.
