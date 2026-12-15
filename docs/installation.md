# Installation

`@dhruv_codess/react-native-vidflow` targets React Native 0.79+, React 19+, and the New Architecture (Fabric & TurboModules).

## Install package and peers

```sh
npm install @dhruv_codess/react-native-vidflow@beta react-native-svg@^15.11.2 react-native-safe-area-context@^5.4.0
```

## Platform requirements

| Platform | Minimum OS | Playback Engine | DRM |
| --- | --- | --- | --- |
| Android | API 24 (Android 7.0) | Media3 ExoPlayer 1.8.0 | Widevine (DASH) |
| iOS | iOS 15.1 | AVPlayer / AVKit | FairPlay (HLS) |

## Android setup

1. Ensure New Architecture is enabled (`newArchEnabled=true` in `android/gradle.properties`).
2. For PiP and orientation locking, configure your activity in `AndroidManifest.xml`:

```xml
<activity
  android:name=".MainActivity"
  android:supportsPictureInPicture="true"
  android:configChanges="keyboard|keyboardHidden|orientation|screenLayout|screenSize|smallestScreenSize|uiMode" />
```

3. Rebuild with `npx react-native run-android`.

## iOS setup

1. Enable **Background Modes -> Audio, AirPlay, and Picture in Picture** in Xcode if using PiP or background audio.
2. Integrate `VFOffline.handleSession` and `VFPlayback.orientationMask` in `AppDelegate.swift` when using background downloads or orientation locking.
3. Install CocoaPods and rebuild:

```sh
cd ios && pod install && cd ..
npx react-native run-ios
```
