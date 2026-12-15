# DRM and Token Refresh

VidFlow integrates Widevine (DASH on Android) and FairPlay (HLS on iOS) without embedding provider secrets or authentication logic.

```tsx
<VidFlowPlayer
  source={{
    type: 'dash',
    uri: 'https://example.com/manifest.mpd',
    drm: { type: 'widevine', licenseUrl: 'https://license.example/widevine', token },
  }}
  player={player}
  tokenProvider={{
    refreshBeforeExpirySeconds: 120,
    timeoutMs: 10000,
    getToken: async ({ mediaId, reason, signal }) => {
      const res = await fetchFreshCredentials(mediaId, reason, signal);
      return { token: res.token, expiresAt: res.expiresAt, sourceUri: res.uri };
    },
  }}
/>
```

## Security practices
- Raw tokens, signed URLs, and license responses are never logged by the library.
- Concurrent token refresh calls are deduplicated into a single in-flight request.
- Stale refresh responses arriving after a source change are discarded automatically.
