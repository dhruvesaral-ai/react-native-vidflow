# Error Recovery and Retry Policy

VidFlow classifies native errors into structured `VidFlowError` categories:
`NETWORK`, `TIMEOUT`, `HTTP`, `MANIFEST`, `SOURCE`, `DECODER`, `DRM`, `LICENSE_EXPIRED`, `AUTHENTICATION`, `STORAGE`, `UNSUPPORTED_FORMAT`, `OFFLINE_CONTENT`, `PERMISSION`, `SECURITY_POLICY`, `UNKNOWN`.

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  retryPolicy={{
    enabled: true,
    maxRetries: 3,
    initialDelayMs: 1000,
    maxDelayMs: 15000,
    backoffMultiplier: 2,
    jitter: true,
    resumePosition: true,
    retryOnReconnect: true,
  }}
  onError={(err) => console.log(err.category, err.code)}
  onRetry={({ attempt, delayMs }) => console.log('Retry', attempt, delayMs)}
  onRetryExhausted={(err) => console.log('Gave up:', err.code)}
/>
```

Permanent failures (`DRM`, `LICENSE_EXPIRED`, `AUTHENTICATION`, `SECURITY_POLICY`, `UNSUPPORTED_FORMAT`, `PERMISSION`) are never retried automatically as network errors. Pending retry timers cancel automatically on unmount, source change, manual cancel (`player.cancelRetry()`), or playback recovery.
