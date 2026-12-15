# Platform Support Matrix

| Capability | Android (Media3 1.8.0) | iOS (AVPlayer 15.1+) | Notes |
| --- | --- | --- | --- |
| Online Clear Video | MP4, HLS, DASH | MP4, HLS | DASH is Android-only |
| DRM | Widevine (DASH) | FairPlay (HLS) | Experimental adapter |
| Offline Downloads | Background ForegroundService | Background `AVAssetDownloadURLSession` | Requires `VFOffline.handleSession` on iOS |
| Offline License Expiry | `OfflineLicenseHelper` seconds | Returns `null` unless `expiresAt` supplied | Platform API difference |
| Buffer Configuration | `DefaultLoadControl` (rebuilds player on change) | `preferredForwardBufferDuration` (in-place) | Not identical across engines |
| Screenshot Protection | `FLAG_SECURE` | Detection only for clear content | FairPlay blackouts screenshots natively |
| Screen Recording Protection | `FLAG_SECURE` | `UIScreen.isCaptured` + pause/obscure | Public APIs only |
| Programmatic PiP Exit | Unsupported (`{ supported: false }`) | `AVPictureInPictureController.stopPictureInPicture` | OS API limitation on Android |
| Native Frame Extraction | `MediaMetadataRetriever` (non-DRM) | `AVAssetImageGenerator` (non-DRM) | Disabled for DRM streams |
| External Subtitles | RN `SubtitleRenderer` (VTT/SRT) | RN `SubtitleRenderer` (VTT/SRT) | Cannot render inside OS PiP |
| AirPlay | N/A | Native `AVPlayer` / `AVRoutePickerView` | Controlled by `allowAirPlay` |
| Chromecast | Optional `@dhruv_codess/react-native-vidflow-cast` | Optional `@dhruv_codess/react-native-vidflow-cast` | Requires Cast SDK in host app |
