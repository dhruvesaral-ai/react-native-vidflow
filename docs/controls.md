# Controls and UI Customization

Pass `controls` for VidFlow's built-in overlay, `controls="native"` for platform controls, or omit `controls` for a headless player.

## Customizing slots

Provide optional slot renderers on `<VidFlowPlayer />`:
- `renderLoading()`
- `renderBuffering()`
- `renderError({ error, retry })`
- `renderReplay({ replay })`
- `renderChapter({ chapter, active })`
- `renderNextVideo({ item, playNow })`
- `renderAutoplayCountdown({ item, secondsRemaining, cancel, playNow })`
- `renderIcon(name, size, color)`
- `theme` (`background`, `text`, `secondary`, `accent`, `panel`, `veil`, `chip`, `track`, `buffer`, `press`, `fontFamily`, `fontSize`, `radius`, `stroke`)

## A-B repeat

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  controls
  repeat={{ mode: 'range', start: 60, end: 120, count: 5, pauseOnComplete: true }}
  onLoopStart={(e) => console.log('Loop iteration:', e.iteration)}
  onLoopComplete={(e) => console.log('Completed loops:', e.iteration)}
/>
```

Or interactively via `player.setLoopStart()`, `player.setLoopEnd()`, and `player.clearLoop()`. Non-seekable live streams automatically reject range loops.
