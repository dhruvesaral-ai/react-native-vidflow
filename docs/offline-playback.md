# Offline Playback

Play downloaded media by passing `{ type: 'offline', videoId }` as `source`.

```tsx
<VidFlowPlayer
  source={{ type: 'offline', videoId: 'lesson-1' }}
  player={player}
  controls
/>
```

## Offline limitations
- Never play before `status === 'completed'`.
- On Android, `VidFlowDownload.licenseRemaining(id)` and `getLicenseStatus(id)` inspect the local Widevine key set.
- On iOS, `AVAssetResourceLoaderDelegate` does not expose FairPlay CKC expiration directly; `licenseRemaining` returns `null` unless `licenseOptions.expiresAt` is supplied by your backend.
- Deleting local downloads does not automatically revoke server-side license quotas.
