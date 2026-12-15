# Troubleshooting

| Symptom | Check |
| --- | --- |
| Native component or module missing | Enable New Architecture (`newArchEnabled=true`), install `react-native-svg` and `react-native-safe-area-context`, run `pod install` on iOS, and rebuild native binaries. |
| Codegen error in `react-native-svg` with RN 0.79 | Pin a compatible `react-native-svg` patch (e.g. `15.11.2`) in your app if `15.16.x` fails `@react-native/codegen`. |
| Controls or watermarks missing in PiP | System PiP windows display native video surfaces only; JS overlays do not render inside OS PiP windows. |
| Thumbnails fail on DRM streams | Native frame extraction is disabled for DRM; supply `vtt`, `sprite`, or `resolver` thumbnails. |
| `exitPictureInPicture()` returns unsupported | Android does not allow apps to dismiss system PiP programmatically. |
