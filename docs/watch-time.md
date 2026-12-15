# Watch-Time Tracking and Resume Position

VidFlow tracks four separate metrics using monotonic clocks and interval merging:

1. **Actual watch time (`watchTime`):** Real wall-clock seconds spent in active playback (pauses and buffering excluded).
2. **Content time watched (`contentWatchTime`):** Media seconds traversed (`speed`-adjusted).
3. **Unique content watched (`uniqueWatchTime`):** Union of merged `watchedRanges` (re-watching does not inflate unique watch time, and forward seeks do not count skipped sections).
4. **Completion percentage (`completionPercentage`):** `uniqueWatchTime / duration * 100` (always `0` for indefinite live streams).

> **Attendance disclaimer:** Client-side watch-time metrics are helpful telemetry, not fraud-resistant attendance proof. Validate completion server-side if required.

## Continue watching (`resumePlayback`)

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  resumePlayback={{
    enabled: true,
    mediaId: 'video-123',
    accountId: 'user-456',
    autoResume: true,
    saveInterval: 10,
    minimumPosition: 15,
    completionThreshold: 0.95,
    storage: yourAsyncStorageAdapter,
  }}
/>
```
