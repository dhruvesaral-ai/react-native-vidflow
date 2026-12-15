# Downloads (`VidFlowDownload`)

Use `VidFlowDownload` and `useVidFlowDownload(videoId)` for background downloads with queue management and optional offline DRM licenses.

```ts
await VidFlowDownload.configure({ concurrency: 2, wifiOnly: true });
await VidFlowDownload.start({ videoId: 'lesson-1', url: 'https://example.com/master.m3u8', type: 'hls', quality: 720 });
```

## API summary
- `configure({ concurrency, wifiOnly })` — `1..6` concurrent transfers, optional Wi-Fi-only policy.
- `start(options)`, `pause(id)`, `resume(id)`, `retry(id, fresh?)`, `cancel(id)`, `remove(id)`.
- `getAll()`, `getStorage()`, `licenseRemaining(id)`, `getLicenseStatus(id, warningSeconds?)`, `renewLicense(options)`, `removeExpired()`.
