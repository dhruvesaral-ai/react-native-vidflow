# Migration Guide (Phases 1–5 to Phase 6)

Phase 6 is backward compatible with all Phase 1–5 imports and props:

- Existing imports (`VidFlowPlayer`, `useVidFlowPlayer`, `VidFlowDownload`, `useVidFlowDownload`, `validateSource`) remain unchanged.
- All new features (`thumbnails`, `repeat`, `resumePlayback`, `playlist`, `subtitles`, `audio`, `networkPolicy`, `bufferConfig`, `retryPolicy`, `tokenProvider`, `analytics`, `live`, `casting`) are opt-in.
- `source` and `playlist` are mutually exclusive TypeScript props on `<VidFlowPlayer />`.
- Existing `watermark` ReactNode prop continues working alongside the newer `watermarks` array.
- If you read `onPlayback().tracks` directly, note that native tracks are now emitted primarily through `onTracks` (and merged onto `player.getAudioTracks()` / `player.getSubtitleTracks()` and cached `playback.tracks`) to avoid serializing full track metadata on every progress tick.
