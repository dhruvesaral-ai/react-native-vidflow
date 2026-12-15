# Thumbnail Seek Previews

Supports WebVTT (`#xywh=` sprite sheets and individual URLs), sprite grids, explicit URL lists, async `getThumbnail` resolvers, local files, and non-DRM native frame extraction (`MediaMetadataRetriever` / `AVAssetImageGenerator`).

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  controls
  thumbnails={{
    enabled: true,
    type: 'vtt',
    uri: 'https://example.com/thumbnails.vtt',
    width: 160,
    height: 90,
    borderRadius: 8,
    preload: true,
    cache: true,
  }}
/>
```

## DRM rules
- Native frame extraction is disabled automatically for DRM-protected media.
- Use authorized provider-supplied VTT/sprite/resolver thumbnails for DRM streams.
- Memory caching uses a bounded LRU cache (`maxCacheEntries`, default `120`) and aborts obsolete requests while scrubbing.
