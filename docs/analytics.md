# Analytics (`AnalyticsEngine` & `useVidFlowAnalytics`)

Analytics are **disabled by default** and never send data anywhere automatically. You control the destination via `analytics.onEvent` or `analytics.adapter`.

```tsx
const stats = useVidFlowAnalytics(player);

<VidFlowPlayer
  source={source}
  player={player}
  analytics={{
    enabled: true,
    mediaId: 'video-123',
    milestones: [10, 25, 50, 75, 90, 100],
    progressInterval: 10,
    metadata: { category: 'education' },
    onEvent: (event) => yourAnalytics.track(event),
  }}
/>
```

## Privacy
- Built-in redaction masks sensitive keys (`token`, `authorization`, `password`, `secret`, `cookie`, `licenseUrl`, `certificateUrl`) and query params (`token=`, `sig=`, `signature=`).
- Pass `redactKeys` to mask additional fields.
