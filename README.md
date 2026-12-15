# VidFlow for React Native

Play HTTPS video on Android and iOS with one React Native component. Use VidFlow’s touch controls, switch to the platform player controls, or build your own interface with a hook.

![Landscape player with playback controls, chapter markers, and a buffered timeline](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/landscape.webp)

**Beta** for React Native’s New Architecture, written in TypeScript and licensed under MIT.

[Installation](#installation) | [Quick start](#quick-start) | [Previews](#previews) | [Controls](#controls) | [Advanced playback & analytics](#advanced-playback-and-analytics) | [Security](#content-security-and-watermarking) | [Offline playback](#offline-playback) | [DRM](#drm) | [Docs](./docs/platform-support.md)

## Installation

The package targets React Native 0.79 or later, React 19 or later, and the New Architecture (Fabric and TurboModules). It includes native code. Use a native build or a custom development client. Expo Go cannot load the module.

Once the beta is published, run the following in your app directory.

```sh
npm install @dhruv_codess/react-native-vidflow@beta react-native-svg@^15.11.2 react-native-safe-area-context@^5.4.0
```

If you already have compatible versions of the two peer dependencies, install only VidFlow. To try a local checkout before publication, run `npm install ../react-native-vidflow` in a neighboring app and install the same peers.

| Platform | Native engine | Clear video | Experimental DRM |
| --- | --- | --- | --- |
| Android 7.0+ (API 24) | Media3 ExoPlayer | MP4, HLS, DASH | Widevine with DASH |
| iOS 15.1+ | AVPlayer | MP4, HLS | FairPlay with HLS |

On Android, rebuild the application with `npx react-native run-android`. On macOS, install pods and rebuild the iOS app.

```sh
cd ios
pod install
cd ..
npx react-native run-ios
```

Use `bundle exec pod install` if your project manages CocoaPods with Bundler. Rebuild after native dependency or Codegen changes. Reloading JavaScript alone will not register the native player.

> **Verification status** — TypeScript checks, 58 automated unit/integration tests, React Native Codegen, and Android debug/release library builds (`:dhruv_codess_react-native-vidflow`) have passed. The iOS implementation still requires an Xcode build on macOS, and physical-device verification is pending across all phases.

## Quick start

Pass an HTTPS URL for a video you have permission to play. The player starts paused. Tap **Play** to begin.

```tsx
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { VidFlowPlayer, useVidFlowPlayer } from '@dhruv_codess/react-native-vidflow';

export default function VideoScreen({ url }: { url: string }) {
  const player = useVidFlowPlayer();

  return (
    <SafeAreaProvider>
      <VidFlowPlayer
        player={player}
        source={{ type: 'mp4', uri: url }}
        controls
        style={{ width: '100%', aspectRatio: 16 / 9 }}
      />
    </SafeAreaProvider>
  );
}
```

Use one `SafeAreaProvider` at your app root. Omit the wrapper here if your app already has one. For adaptive streaming, set `type` to `'hls'` for an HLS playlist or `'dash'` for an Android DASH manifest.

## Previews

These are rendered examples of the shared controls using a generated still and sample stream metadata. Available buttons and tracks depend on the source and the callbacks you provide.

![Embedded player with skip buttons, playback speed, and video quality](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/embedded.webp)

| Portrait fullscreen | Settings | Video quality |
| --- | --- | --- |
| ![Portrait player](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/portrait.webp) | ![Portrait settings sheet](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/portrait-settings.webp) | ![Portrait resolution selector](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/portrait-quality.webp) |

| Landscape settings | Playback speed |
| --- | --- |
| ![Landscape settings panel](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/landscape-settings.webp) | ![Landscape speed selector](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/landscape-speed.webp) |

<details>
<summary>More player states and gestures</summary>

| Seeking | Double-tap skip |
| --- | --- |
| ![Seek timestamp](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/seek.webp) | ![Skip feedback](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/double.webp) |
| ![Brightness feedback](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/brightness.webp) | ![Volume feedback](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/volume.webp) |
| ![Playback controls locked](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/locked.webp) | ![Controls hidden](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/hidden.webp) |
| ![Initial loading](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/loading.webp) | ![Buffering](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/buffering.webp) |
| ![Connection lost](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/network.webp) | ![Playback error](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/error.webp) |
| ![Paused player](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/paused.webp) | ![Replay after completion](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/ended.webp) |

[Portrait speed selector](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/portrait-speed.webp) | [Landscape quality selector](https://raw.githubusercontent.com/dhruvesaral-ai/react-native-vidflow/main/docs/previews/landscape-quality.webp)

</details>

If your package viewer hides relative images, open `docs/previews` in the installed package or [browse the published beta previews](https://unpkg.com/@dhruv_codess/react-native-vidflow@beta/docs/previews/).

## Controls

| Prop | Behavior |
| --- | --- |
| `controls` or `controls={true}` | VidFlow overlay with gestures, timeline, and settings |
| `controls="native"` | Platform playback controls |
| `controls={false}` or omitted | Headless player for a custom interface |

### Customize the overlay

```tsx
import React, { useState } from 'react';
import { View } from 'react-native';
import { VidFlowPlayer, useVidFlowPlayer, type Source } from '@dhruv_codess/react-native-vidflow';

export function Watch({ source, back }: { source: Source; back: () => void }) {
  const player = useVidFlowPlayer();
  const [full, setFull] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <VidFlowPlayer
        source={source}
        player={player}
        controls
        title="Above the Clouds"
        theme={{ accent: '#3B82F6', fontSize: 15, radius: 16 }}
        chapters={[
          { time: 0, title: 'The trail' },
          { time: 190, title: 'First light' },
          { time: 365, title: 'The ridge' },
        ]}
        onBack={back}
        fullscreen={full}
        onFullscreenChange={setFull}
        style={full ? { flex: 1 } : { width: '100%', aspectRatio: 16 / 9 }}
      />
    </View>
  );
}
```

| Prop | What you control |
| --- | --- |
| `source`, `player` | Required media source and controller returned by `useVidFlowPlayer()` |
| `style`, `insets` | Container size and optional safe-area overrides |
| `title`, `chapters` | Optional title and chapter markers in seconds |
| `theme` | Colors, font family, font size, panel radius, and icon stroke width |
| `renderIcon(name, size, color)` | Return a custom icon or return `undefined` to use the default |
| `hiddenControls`, `autoHideMs` | Hide named controls and change the auto-hide delay |
| `watermark` | Overlay a React node. Prefer `watermarks` for dynamic positioning and modes. |
| `fullscreen`, `onFullscreenChange` | The app controls layout, orientation, navigation, and system bars |
| `onBack`, `onPictureInPicture` | Optional host actions. A custom PiP callback overrides the built-in entry action. |
| `onPlayback` | Receives state, position, duration, error code, and optional buffered time and tracks |

**Gestures** — Tap to show or hide controls. Double-tap either side to skip ten seconds. Swipe vertically on the left to dim the video or on the right to change player volume. Both adjustments stay within the player. Pinch to switch between fit and fill. Tap a locked screen to reveal the unlock button.

**Tracks** — Quality options come from the stream. Selecting a resolution sets a preferred ceiling. Auto lets the playback engine adapt. Audio and subtitle menus use tracks embedded in the stream.

### Build your own controls

```tsx
import React from 'react';
import { Button, View } from 'react-native';
import { VidFlowPlayer, useVidFlowPlayer, type Source } from '@dhruv_codess/react-native-vidflow';

export function CustomPlayer({ source }: { source: Source }) {
  const player = useVidFlowPlayer();
  return (
    <View>
      <VidFlowPlayer source={source} player={player} style={{ width: '100%' }} />
      <Button title={player.paused ? 'Play' : 'Pause'}
        onPress={player.paused ? player.play : player.pause} />
      <Button title="Start over" onPress={() => player.seekTo(0)} />
      <Button title="1.5× speed" onPress={() => player.setSpeed(1.5)} />
    </View>
  );
}
```

`seekTo` accepts nonnegative seconds. `setSpeed` accepts 0.25 through 3. The built-in menu offers eight presets up to 2×. Use `onPlayback` for observed playback state, including buffering and completion.

## Advanced playback and analytics

Phase 6 adds opt-in hooks, adapters, and native playback enhancements while keeping basic single-source usage unchanged:

- **Seek thumbnail previews** (`thumbnails`): WebVTT (`#xywh=` sprites), sprite grids, URL lists, async resolvers, local files, and non-DRM native frames with LRU caching. See [thumbnails.md](./docs/thumbnails.md).
- **A-B repeat & looping** (`repeat`, `player.setLoopRange`, `player.setLoopStart`, `player.setLoopEnd`): Native boundary callbacks and seek bar range markers. See [controls.md](./docs/controls.md).
- **Continue watching & resume** (`resumePlayback`, `useVidFlowProgress`): Account-scoped `ProgressStorage`, conflict resolution, and `ResumeDialog`. See [watch-time.md](./docs/watch-time.md).
- **Playlists & autoplay** (`useVidFlowPlaylist`, `<VidFlowPlayer playlist={playlist} />`): Shuffle with history, repeat modes, preload, countdown, and dynamic source resolution. See [playlists.md](./docs/playlists.md).
- **External subtitles** (`subtitles`): `.vtt` and `.srt` parsers, safe plain-text rendering, RTL/Unicode, styling, and sync offset. See [subtitles.md](./docs/subtitles.md).
- **Audio, network & buffer control** (`audio`, `networkPolicy`, `bufferConfig`, `retryPolicy`, `tokenProvider`): Rich track metadata, Wi-Fi/cellular quality caps, Media3 `DefaultLoadControl` / `AVPlayerItem.preferredForwardBufferDuration`, exponential backoff, and deduplicated token refresh. See [network-policy.md](./docs/network-policy.md) and [error-recovery.md](./docs/error-recovery.md).
- **Provider-agnostic analytics & accurate watch-time** (`analytics`, `useVidFlowAnalytics`): Merged `WatchedRanges`, speed-aware vs. actual watch time, milestones, bounded queue, and sensitive field redaction. See [analytics.md](./docs/analytics.md) and [watch-time.md](./docs/watch-time.md).
- **Live streaming & optional casting** (`live`, `casting`): Live edge detection, DVR seekable window, native iOS AirPlay, and optional `@dhruv_codess/react-native-vidflow-cast`. See [live-streaming.md](./docs/live-streaming.md) and [casting.md](./docs/casting.md).

Full guides are available in [docs/](./docs/platform-support.md):
[Player API](./docs/player-api.md) | [Playlists](./docs/playlists.md) | [Analytics](./docs/analytics.md) | [Watch-Time](./docs/watch-time.md) | [Subtitles](./docs/subtitles.md) | [Thumbnails](./docs/thumbnails.md) | [Live](./docs/live-streaming.md) | [Network & Buffers](./docs/network-policy.md) | [Error Recovery](./docs/error-recovery.md) | [Casting](./docs/casting.md) | [Security](./docs/security.md) | [Performance](./docs/performance.md) | [Platform Support](./docs/platform-support.md) | [Migration](./docs/migration.md)

## Picture in picture and background playback

These features are opt-in. A player pauses in the background by default. Keep the same player mounted when the window changes size. Dismissing the screen or killing the process ends playback.

```tsx
import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { VidFlowPlayer, useVidFlowPlayer, type Source } from '@dhruv_codess/react-native-vidflow';

export function Movie({ source }: { source: Source }) {
  const player = useVidFlowPlayer();
  const [full, setFull] = useState(false);
  const [pip, setPip] = useState(false);
  const expanded = full || (Platform.OS === 'android' && pip);

  return (
    <View style={{ flex: 1 }}>
      <VidFlowPlayer
        source={source}
        player={player}
        controls
        title="Above the Clouds"
        pictureInPicture={{ enabled: true, autoEnter: true }}
        backgroundPlayback={{ enabled: true, showNotification: true }}
        fullscreen={full}
        fullscreenOptions={{ autoRotate: true, immersive: true, orientation: 'auto' }}
        onFullscreenChange={setFull}
        onPipChange={setPip}
        onLifecycleError={code => console.warn(code)}
        style={expanded ? { flex: 1 } : { width: '100%', aspectRatio: 16 / 9 }}
      />
    </View>
  );
}
```

- **PiP** — Enable the built-in button with `pictureInPicture.enabled`. Set `autoEnter` to request PiP when leaving active playback. The OS can deny entry. `onPipChange` reports native transitions. Use `onPictureInPicture` only to override the built-in action.
- **Background audio** — Enable `backgroundPlayback.enabled` for playback outside PiP. Android requires a visible media notification for its foreground service even if `showNotification` is false. On iOS, false disables VidFlow’s Now Playing metadata and remote command registration. Keep one active player per app for system controls.
- **Fullscreen** — The parent owns layout and navigation. `autoRotate` requests fullscreen on a landscape transition and exits on a portrait transition. Use `orientation: 'portrait'` or `'landscape'` to request a fixed orientation while fullscreen. `'auto'` leaves the orientation policy with the host. The OS can override requests on tablets and in multi-window mode. Immersive mode requests hidden system bars on Android and a hidden status bar on iOS.
- **Interruption handling** — Media3 handles Android audio focus. iOS uses a shared playback audio session for background audio or PiP. Interruption recovery follows system resume permission. Headphone disconnection pauses playback. Coordinate audio session ownership with other media libraries.

### Android host setup

Use a ComponentActivity-based host such as ReactActivity. In your application's AndroidManifest.xml, merge these attributes into the existing player activity, preserving its other configChanges entries.

```xml
<activity
  android:name=".MainActivity"
  android:supportsPictureInPicture="true"
  android:configChanges="keyboard|keyboardHidden|orientation|screenLayout|screenSize|smallestScreenSize|uiMode" />
```

Android PiP requires API 26+ and device support. Android 12+ supports system auto-entry. Earlier supported releases use the activity leave hint. Android puts the entire activity in PiP. While active, hide surrounding navigation and other content and give the player all available space. The library declares its private media playback foreground service and permissions. Review [Android PiP](https://developer.android.com/develop/ui/views/picture-in-picture) and [Media3 background playback](https://developer.android.com/media/media3/session/background-playback) before release.

### iOS host setup

Enable **Background Modes → Audio, AirPlay, and Picture in Picture** in Xcode. In Info.plist include `audio` under `UIBackgroundModes` and declare all supported interface orientations. Native controls use AVPlayerViewController. The custom overlay uses AVPictureInPictureController with AVPlayerLayer on supported devices. See [Apple’s PiP guide](https://developer.apple.com/documentation/avkit/adopting-picture-in-picture-in-a-custom-player).

For orientation locking, import `DhruvVidFlow` and integrate this method in your AppDelegate, respecting any existing app orientation restrictions.

```swift
func application(_ application: UIApplication,
  supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
  VFPlayback.orientationMask()
}
```

### Device checks

Use the example switches to test each policy separately. Start playback, press Home, restore PiP, dismiss PiP, switch apps with audio enabled, and pause from the lock screen and a headset. Repeat with the switches off. Check audio interruption recovery, both rotations, manual fullscreen exit, and teardown. Confirm the notification disappears and the original orientation returns after closing the player. Repeat with offline and protected media on actual devices.

## Offline playback

Use a stable, account-scoped ID of 1–128 letters, digits, underscores, or hyphens. Configure the queue before starting a transfer. Start downloads while the app is visible.

```tsx
import React from 'react';
import { Text } from 'react-native';
import {
  VidFlowDownload, VidFlowPlayer, useVidFlowDownload, useVidFlowPlayer,
} from '@dhruv_codess/react-native-vidflow';

export async function saveVideo(videoId: string, url: string) {
  await VidFlowDownload.configure({ concurrency: 2, wifiOnly: true });
  await VidFlowDownload.start({ videoId, url, type: 'hls', quality: 720 });
}

export function SavedVideo({ videoId }: { videoId: string }) {
  const player = useVidFlowPlayer();
  const item = useVidFlowDownload(videoId);

  if (item.error) return <Text>Unable to read download status.</Text>;
  if (item.status !== 'completed') {
    return <Text>{item.status ?? 'No download'} {Math.round((item.progress ?? 0) * 100)}%</Text>;
  }
  return <VidFlowPlayer player={player} controls style={{ width: '100%' }}
    source={{ type: 'offline', videoId }} />;
}
```

A resolved `start()` means the transfer was submitted. Wait for `completed` before playing offline. Progress ranges from 0 to 1. Speed is in bytes per second. Estimated time is in seconds or `null` when the total is unknown.

| Method on `VidFlowDownload` | Purpose |
| --- | --- |
| `configure({ concurrency, wifiOnly })` | Set 1–6 parallel transfers and network policy |
| `pause(id)`, `resume(id)` | Control an individual transfer |
| `retry(id, freshOptions?)` | Android retries the original URL. On iOS pass fresh options after relaunch or for DRM. |
| `cancel(id)`, `remove(id)` | Discard the download and its local data |
| `getAll()`, `getStorage()` | Read queue status and storage estimates in bytes |
| `renewLicense(options)`, `licenseRemaining(id)` | Supply fresh credentials or check the remaining lease in seconds |
| `getLicenseStatus(id, warningSeconds?)` | Return `{ videoId, status, remainingSeconds }` (`valid`, `expiring`, `expired`, `unknown`, `clear`) |
| `removeExpired()` | Explicitly remove confirmed expired items. Unknown expiry is skipped. |

**Android** uses a foreground download service. Handle notification permission on Android 13+. Wi-Fi-only preparation needs an active Wi-Fi connection. If a URL expires, remove the failed entry and start again with a fresh URL.

**iOS** uses background URL sessions. The Wi-Fi setting disables cellular transfers for those sessions. Separate DRM requests follow their own network policy. Forward background events from your app delegate and preserve any existing handlers for unrelated sessions.

```swift
import DhruvVidFlow

// Inside AppDelegate
func application(_ application: UIApplication,
  handleEventsForBackgroundURLSession identifier: String,
  completionHandler: @escaping () -> Void) {
  if !VFOffline.handleSession(identifier, completion: completionHandler) {
    // Delegate other sessions to your existing handler if you have one.
    completionHandler()
  }
}
```

Omit `quality` for MP4. Adaptive downloads use a preferred maximum height on Android and a minimum presentation size on iOS. The operating system can defer background work. Test interruption and recovery on a physical device.

## DRM

The experimental adapter supports the DoveRunner `pallycon-customdata-v2` license header. Other license protocols require an adapter. Your backend supplies the authorized stream URL and short-lived license token.

```ts
import type { Source } from '@dhruv_codess/react-native-vidflow';

export function widevine(uri: string, licenseUrl: string, token: string): Source {
  return { type: 'dash', uri, drm: { type: 'widevine', licenseUrl, token } };
}

export function fairplay(
  uri: string, licenseUrl: string, token: string, certificateUrl: string, contentId: string,
): Source {
  return { type: 'hls', uri, drm: { type: 'fairplay', licenseUrl, token, certificateUrl, contentId } };
}
```

For protected downloads, pass the same `drm` object to `start()` with an offline entitlement. Android requires Widevine initialization data in the DASH manifest. The iOS implementation targets single-key FairPlay content. A remaining license duration of `null` means unknown, including on iOS.

Keep provider secrets on your backend. Never log the full source or put license credentials in URLs. Native download systems may persist media URLs. Enforce access before offline playback and remove private downloads on logout. Local deletion may leave provider-side license quotas unchanged.

## Content security and watermarking

All security and watermark features are **opt-in and disabled by default**. Combine `security`, `watermarks`, and `licenseOptions` with native DRM when distributing protected video.

```tsx
import React from 'react';
import {
  VidFlowPlayer,
  useVidFlowPlayer,
  type Source,
} from '@dhruv_codess/react-native-vidflow';

export function ProtectedPlayer({ source, userId }: { source: Source; userId: string }) {
  const player = useVidFlowPlayer();

  return (
    <VidFlowPlayer
      source={source}
      player={player}
      controls
      security={{
        preventScreenshots: true,
        preventScreenRecording: true,
        protectAppSwitcher: true,
        allowExternalDisplay: false,
        allowAirPlay: false,
        captureAction: 'pause',
      }}
      watermarks={[
        {
          type: 'text',
          text: `User ID: ${userId}`,
          mode: 'floating',
          opacity: 0.3,
          fontSize: 14,
          color: '#FFFFFF',
          rotation: -20,
          interval: 10000,
          animated: true,
        },
        {
          type: 'image',
          source: require('./logo.png'),
          position: 'top-right',
          opacity: 0.5,
          width: 80,
          height: 40,
        },
      ]}
      licenseOptions={{
        expirationWarningSeconds: 300,
        onRenewLicense: async ({ reason, videoId }) => {
          // Fetch fresh credentials from your backend without embedding secrets in the app.
          const fresh = await fetchFreshPlaybackCredentials(reason, videoId);
          return fresh;
        },
      }}
      onScreenCaptureChange={(e) => console.log('Capture:', e.captured)}
      onScreenshotDetected={(e) => console.log('Screenshot at:', e.timestamp)}
      onExternalDisplayChange={(e) => console.log('External display:', e.connected, e.type)}
      onSecurityViolation={(e) => console.log('Violation:', e.type, e.active)}
      onLicenseExpiring={(e) => console.log('Expiring in:', e.remainingSeconds)}
      onLicenseExpired={() => console.log('License expired')}
      onLicenseRenewed={() => console.log('License renewed')}
    />
  );
}
```

### Security options (`security`)

| Option | Default | Behavior |
| --- | --- | --- |
| `preventScreenshots` | `false` | Sets `FLAG_SECURE` on the active Android window; emits `screenshot` violations on iOS when detected |
| `preventScreenRecording` | `false` | Sets `FLAG_SECURE` on Android; detects `UIScreen.isCaptured` on iOS and enforces `captureAction` |
| `protectAppSwitcher` | `false` | Protects Android Recents snapshots (`FLAG_SECURE` / API 33+ `setRecentsScreenshotEnabled(false)`) and covers iOS views with an opaque shield on resign-active |
| `allowExternalDisplay` | `true` | Detects external/presentation displays and restricts playback when `false` |
| `allowAirPlay` | `true` | Configures `AVPlayer.allowsExternalPlayback` on iOS and restricts AirPlay when `false` |
| `captureAction` | `'pause'` | `'pause'` pauses and obscures playback; `'obscure'` covers the video with the fallback UI; `'none'` emits callbacks only |
| `messages` | — | Optional per-reason fallback messages (`screenshot`, `screen_recording`, `external_display`, `airplay`, `drm_output_protection`, `license_expired`) |
| `renderFallback` | — | Custom React fallback component receiving `{ reason, message, canRetry, retry }` |

### Dynamic watermarks (`watermarks`)

Pass one or more entries in `watermarks`. The legacy `watermark` ReactNode prop remains supported and renders across both controlled and headless players.

- **Types:** `'text'` (`text`, `fontFamily`, `fontSize`, `color`), `'image'` (`source`, `width`, `height`), and `'component'` (`render` or `component`).
- **Modes:** `'fixed'` (`position`: `'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | { x, y }`), `'floating'` (moves to random safe coordinates every `interval` ms with smooth animation unless reduced motion is enabled), and `'tiled'` (staggered repeating grid with `tileSpacing`).
- **Styling & bounds:** Configurable `opacity`, `rotation` (degrees), `animated`, and `safeArea`. Bounds respect safe-area insets and reserve space away from playback controls.

### License lifecycle (`licenseOptions`)

- `expirationWarningSeconds` sets the warning window before expiration (`onLicenseExpiring`).
- `expiresAt` accepts an optional epoch timestamp in milliseconds for client-tracked online/offline leases.
- `onRenewLicense` lets your app supply fresh credentials (`Source` or `Source['drm']`, or renew an offline download via `VidFlowDownload.renewLicense()`). VidFlow deduplicates concurrent renewal calls and never logs tokens, license URLs, or license responses.
- For offline Widevine downloads on Android, `VidFlowDownload.getLicenseStatus(videoId, warningSeconds)` reports `'valid' | 'expiring' | 'expired' | 'unknown' | 'clear'`.

### Platform compatibility matrix

| Feature | Android (Media3 / Widevine) | iOS (AVPlayer / FairPlay) | Platform limitations |
| --- | --- | --- | --- |
| Prevent screenshots | Supported (`FLAG_SECURE`) | Detection only (`UIApplicationUserDidTakeScreenshotNotification`); FairPlay frames blackout natively | iOS does not allow blocking screenshots of clear (non-DRM) views with public APIs |
| Prevent screen recording | Supported (`FLAG_SECURE`) | Supported (`UIScreen.isCaptured` + `pause`/`obscure`) | Requires `preventScreenRecording: true`; iOS detects capture via `UIScreen` |
| App-switcher snapshot protection | Supported (`FLAG_SECURE` / API 33+ `setRecentsScreenshotEnabled`) | Supported (native shield on `UIApplicationWillResignActiveNotification`) | Applied only while the player view is mounted and active; restored on unmount |
| Multiple player instances | Supported (reference-counted per `Window`) | Supported (per-view shield & `AVPlayer` settings) | Window `FLAG_SECURE` is restored to its pre-player state when the last secure player unmounts |
| External display restriction | Supported (`DisplayManager` presentation displays) | Supported (`UIScreen.screens` + `mirroredScreen`) | Wired/wireless presentation displays; DRM HDCP is enforced by Widevine/FairPlay CDM |
| AirPlay restriction | N/A | Supported (`AVPlayer.allowsExternalPlayback`) | iOS-specific feature |
| Watermarks during system PiP | Not rendered inside PiP window | Not rendered inside PiP window | OS-managed PiP windows render the native video layer only; React Native overlays cannot draw inside system PiP |
| Offline license remaining time | Supported (Widevine `OfflineLicenseHelper`) | Returns `null` (unknown) unless `expiresAt` is provided | `AVAssetResourceLoaderDelegate` does not expose FairPlay CKC expiration directly |

### Android & iOS security configuration

- **Android:** The library manifest declares `android.permission.DETECT_SCREEN_CAPTURE` (install-time permission on Android 14+ for screenshot detection when `FLAG_SECURE` is off). No extra Activity changes are required for `FLAG_SECURE` or `DisplayManager`.
- **iOS:** Uses supported public UIKit and AVFoundation APIs only (`UIScreenCapturedDidChangeNotification`, `UIApplicationUserDidTakeScreenshotNotification`, `UIApplicationWillResignActiveNotification`, `UIScreenDidConnectNotification`, `AVPlayer.allowsExternalPlayback`). No private APIs are used.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Native component or module missing | Enable the New Architecture, install the peers, reinstall pods on iOS, then rebuild the native app. |
| No controls | Pass `controls` and give the player a visible width and height or aspect ratio. |
| Only Auto is available | Check whether the manifest advertises supported video variants. |
| Fullscreen or PiP button missing | Enable the overlay, supply `onFullscreenChange` for fullscreen and set `pictureInPicture.enabled` for PiP. Check the host settings below. |
| Offline playback fails | Verify the ID, completed status, local storage, and license entitlement. |

## Run the example and tests

From a source checkout, install dependencies at the repository root and run the checks.

```sh
npm install
npm run typecheck
npm test
cd example
npm install
npm start
```

In another terminal, run `npm run android` from `example`. For iOS, run `bundle install` in `example`, install pods in `example/ios`, then run `npm run ios` from `example`. The playground accepts clear HTTPS streams. The example app and tests are excluded from the npm package.

## License

[MIT](./LICENSE) © Dhruv Verma. Media, DRM services, and third-party dependencies retain their own licensing terms.
