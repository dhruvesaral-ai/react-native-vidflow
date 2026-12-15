# Casting (AirPlay and Chromecast)

Casting is optional and disabled by default. Core playback does not bundle Google Cast dependencies.

## AirPlay (iOS)
`AVPlayer` and `AVKit` (`AVRoutePickerView`) provide native AirPlay support on iOS with no companion package required:

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  controls
  casting={{ enabled: true, allowAirPlay: true, showCastButton: true }}
/>
```

## Chromecast (Optional Companion Adapter)
Install the optional adapter and `react-native-google-cast` in your app when Chromecast support is needed:

```tsx
import { createGoogleCastAdapter } from '@dhruv_codess/react-native-vidflow-cast';

const castAdapter = createGoogleCastAdapter();

<VidFlowPlayer
  source={source}
  player={player}
  controls
  casting={{ enabled: true, allowChromecast: true, adapter: castAdapter }}
/>
```

### Security & DRM casting rules
- Local DRM credentials/tokens are never sent to a receiver.
- Offline downloads and restricted external displays (`security.allowExternalDisplay: false` / `allowAirPlay: false`) cannot be cast.
- Google Cast requires configuring your Google Cast Receiver App ID and native iOS/Android Cast SDK setup in your host app.
