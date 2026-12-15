# Content Security and Watermarking

All security and watermark features are opt-in and disabled by default.

- **Android:** Applies per-window reference-counted `FLAG_SECURE` (`preventScreenshots` / `preventScreenRecording`) and API 33+ `setRecentsScreenshotEnabled` (`protectAppSwitcher`), detects presentation displays via `DisplayManager`, and monitors Widevine offline license expiration.
- **iOS:** Observes `UIScreen.isCaptured` (`UIScreenCapturedDidChangeNotification`), `UIApplicationUserDidTakeScreenshotNotification`, `UIApplicationWillResignActiveNotification` (app-switcher privacy shield), `UIScreen` external connections, and `AVPlayer.allowsExternalPlayback` (`allowAirPlay`).
- **Dynamic watermarks:** `fixed`, `floating`, and `tiled` modes with `text`, `image`, and `component` types, safe-area awareness, control avoidance, and reduced-motion support.

> **Limitations:** iOS public APIs cannot prevent screenshots of clear (non-DRM) views; FairPlay frames blackout natively. System Picture-in-Picture windows render only the native video surface, so React Native watermarks and overlays cannot draw inside OS PiP windows.
