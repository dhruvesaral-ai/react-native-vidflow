# Network-Aware Adaptive Streaming & Buffer Management

Native Media3 / AVPlayer ABR remains the default bitrate engine.

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  networkPolicy={{
    enabled: true,
    wifiMaxHeight: 1080,
    cellularMaxHeight: 480,
    dataSaver: false,
    pauseOnCellular: false,
    resumeOnReconnect: true,
    maxBitrate: 5000000,
  }}
  bufferConfig={{
    profile: 'balanced',
    minBufferMs: 15000,
    maxBufferMs: 50000,
    bufferForPlaybackMs: 2500,
    bufferForPlaybackAfterRebufferMs: 5000,
    backBufferMs: 10000,
  }}
/>
```

## Platform differences
- **Android:** `DefaultLoadControl` applies `minBufferMs`, `maxBufferMs`, `bufferForPlaybackMs`, `bufferForPlaybackAfterRebufferMs`, and `backBufferMs`. Changing `bufferConfig` values recreates `ExoPlayer` while preserving source, position, speed, and play/pause state.
- **iOS:** Uses `AVPlayerItem.preferredForwardBufferDuration` and `AVPlayer.automaticallyWaitsToMinimizeStalling` without recreating `AVPlayer`.
- Video quality settings act as preferred upper ceilings (`maxHeight` / `preferredMaximumResolution`) rather than strict locking across all manifests.
