# @dhruv_codess/react-native-vidflow

Experimental 0.1.0-beta.1 player for React Native 0.79 with Fabric. The host owns authentication and supplies short-lived stream and license credentials. No eSaral APIs or stored downloads are accessed.

## Install

`npm install @dhruv_codess/react-native-vidflow@beta`

Enable the New Architecture and rebuild your app. For iOS, install pods on macOS first. This beta has no device playback verification. The iOS code has not been compiled. Offline playback and downloads are experimental.

## Try the playground from the source checkout

The npm tarball excludes the example app.

Install Node 20 or later and the React Native 0.79 native prerequisites. From this directory run `npm install`, `npm run typecheck` and `npm test`. In `example` run `npm install` followed by `npm start`. Use another terminal in example for `npm run android`. For iOS use a Mac, run `bundle install`, `cd ios && bundle exec pod install`, then `npm run ios` from example.

Enter an authorized HTTPS media URL and choose the corresponding format. The playground form is for unencrypted content. Test play, pause, seeking, rate, application backgrounding and switching sources. Verify playback stops when the view unmounts. Test DRM separately on physical devices.

## Player

```tsx
import {VidFlowPlayer, useVidFlowPlayer, type Source} from '@dhruv_codess/react-native-vidflow';

function Lesson({source}: {source: Source}) {
  const player = useVidFlowPlayer();
  return <VidFlowPlayer source={source} player={player} controls style={{aspectRatio:16/9}} />;
}
```

Use player.play(), pause(), seekTo(seconds) and setSpeed(rate) for custom controls. The onPlayback callback receives state, position and duration in seconds, plus an error code. Native controls are optional. Hosts should use playback events for observed state.

| Platform | Clear streaming | Initial DRM adapter |
| --- | --- | --- |
| Android Media3 | DASH, HLS, MP4 | Widevine DASH |
| iOS AVPlayer | HLS, MP4 | FairPlay HLS |

The initial adapter uses the DoveRunner pallycon-customdata-v2 header. Pass drm.type, drm.token and drm.licenseUrl. For FairPlay supply drm.certificateUrl and the provider's drm.contentId. Never commit credentials, print the configuration, or include license tokens in analytics. Token refresh and other license protocols are pending.

## Offline downloads

```tsx
import {VidFlowDownload, useVidFlowDownload, VidFlowPlayer, useVidFlowPlayer} from '@dhruv_codess/react-native-vidflow';

async function downloadLesson(videoId: string, url: string) {
  await VidFlowDownload.configure({concurrency: 2, wifiOnly: true});
  await VidFlowDownload.start({videoId, url, type: 'hls', quality: 720});
}

function OfflineLesson({videoId}: {videoId: string}) {
  const player = useVidFlowPlayer();
  const item = useVidFlowDownload(videoId);
  if (item.status !== 'completed') return null;
  return <VidFlowPlayer player={player} controls style={{aspectRatio:16/9}}
    source={{type:'offline',videoId}} />;
}
```

Use unique, account-scoped IDs of 1–128 letters, numbers, underscores or hyphens. Enforce access in the host before playback and remove private downloads on logout. Use stable URLs that remain valid throughout a download. Native download systems can persist URLs. Keep license credentials out of query strings.

- Call start while the app is visible. Successful resolution means that work was submitted. Check getAll() or the hook for completion. Progress is 0–1, speed is bytes/second and estimatedTime is seconds or null. Adaptive streams may have unknown byte counts. getStorage() returns freeBytes and usedBytes, with estimates on iOS.
- pause, resume, retry, cancel and remove accept a video ID. Both cancel and remove discard the download. Android retries the original URL. If it expired, remove the failed item and start with a new URL. On iOS pass retry(id, freshOptions) after relaunch or for DRM. Renew with renewLicense(freshOptions) using the same content and a newly authorized token.
- For DRM use the same drm object as streaming and an offline-enabled license. Android requires Widevine initialization data in the DASH manifest. Android stores the opaque MediaDrm key set ID. iOS stores single-key FairPlay data in the device-only Keychain. Multi-key assets and live streams are outside the tested scope. Do not assume that removing local files releases server-side license quotas.
- licenseRemaining(id) returns seconds or null when unknown. iOS has no generic lease duration API in this adapter. removeExpired() only removes confirmed expired licenses and must be invoked explicitly.
- Android uses Media3 with a foreground service. Request notification permission from the host on Android 13+. Wi-Fi-only mode requires Wi-Fi when preparing a stream. Quality is a preferred maximum height. Android supports DASH, HLS and MP4. Verify process restarts and system foreground time limits on physical devices.
- iOS supports HLS and clear MP4. The Wi-Fi setting disables cellular transfers for the background session. Configure it before starting the queue. It does not restrict separate DRM calls. HLS height is a minimum presentation preference. Forward background session events as shown in the example AppDelegate. The system can defer transfers and user force-quit can interrupt them.
- The playground uses one clear-stream slot. Load a short file, download it, pause, resume, background the app, reopen and check progress. After completion enable airplane mode, restart, tap Play offline and seek near the end. Remove the file and confirm it disappears. Repeat with provider-issued credentials from a test host for DRM.

## Migration gates

1. Build both example apps and verify seeking, audio interruptions, expiry and DRM playback on actual devices. The iOS implementation needs Xcode verification.
2. Keep the host’s existing offline reader for legacy IDs. Preserve Android vidflow_downloads preferences, Media3 cache directory and license key associations. Only one SimpleCache owner may open the directory. Preserve iOS asset bookmarks, key files, app identity and background session identifiers. Verify an in-place update without re-downloading or changing keys. A separate playground cannot access the installed app's private files.
3. Verify license renewal, queue recovery and quality selection. Add captions, PiP, fullscreen, optional controls, watermarks, capture policies and supported casting integrations. Test provider restrictions separately.
4. Roll out behind a host feature flag with the current player available for rollback. Keep attendance, analytics delivery, enrollment and token issuance in the host.

## License

MIT applies to the library code. Media, DRM credentials and third-party services require separate authorization.
