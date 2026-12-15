# Live Streaming

```tsx
<VidFlowPlayer
  source={{ type: 'hls', uri: 'https://example.com/live.m3u8' }}
  player={player}
  controls
  live={{
    enabled: true,
    showLiveIndicator: true,
    showGoLiveButton: true,
    enableDvr: true,
    liveEdgeToleranceMs: 5000,
  }}
/>
```

Programmatic helpers:
- `player.seekToLiveEdge()`
- `player.isAtLiveEdge()`
- `player.getLiveLatency()`
- `player.getSeekableRange()`

Indefinite-duration live streams do not emit VOD completion percentages.
