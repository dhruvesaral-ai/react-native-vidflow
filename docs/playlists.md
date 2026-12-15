# Playlists and Autoplay

```tsx
const playlist = useVidFlowPlaylist({
  items: videos,
  initialIndex: 0,
  autoplay: true,
  autoplayCountdown: 5,
  repeatMode: 'off',
  shuffle: false,
  preloadNext: true,
  resolveSource: async (item, signal) => fetchSignedSource(item.id, signal),
});

<VidFlowPlayer playlist={playlist} player={player} controls />;
```

`source` and `playlist` are mutually exclusive in TypeScript to prevent conflicting configurations.
Shuffle preserves a playback history stack so `playlist.previous()` returns through previously played items.
