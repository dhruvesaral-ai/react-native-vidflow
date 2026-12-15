# Performance and Memory

- **Separated metadata vs. progress events:** Track metadata is emitted via `onTracks` only when tracks change instead of on every periodic tick.
- **Configurable progress interval:** Set `analytics.progressInterval` (seconds) to adjust native tick frequency.
- **Bounded caches:** `ThumbnailCache` uses an LRU cap (`maxCacheEntries`, default `120`), `EventQueue` uses a bounded queue (`maxQueueSize`, default `200`), and `WatchedRanges` merges intervals and bounds disjoint range fragments.
- **Native frame extraction:** Runs off the UI thread (`VidFlowDownloads.worker` on Android, `AVAssetImageGenerator` async queue on iOS), cancels obsolete scrub requests, and skips DRM content.
- **Cleanup:** View disposal and `player.release()` cancel pending timers, `AbortController` requests, KVO observers, `NWPathMonitor`, `DisplayManager`, and native player instances.
