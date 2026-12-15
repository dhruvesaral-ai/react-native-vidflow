# External Subtitles and Captions

Supports WebVTT (`.vtt`), SubRip (`.srt`), embedded stream tracks, Unicode/RTL scripts, overlapping cues, and synchronization offset.

```tsx
<VidFlowPlayer
  source={source}
  player={player}
  controls
  subtitles={{
    enabled: true,
    defaultLanguage: 'en',
    offsetSeconds: 0,
    tracks: [
      { id: 'en', title: 'English', language: 'en', type: 'vtt', uri: 'https://example.com/en.vtt' },
      { id: 'hi', title: 'Hindi', language: 'hi', type: 'srt', uri: 'https://example.com/hi.srt' },
    ],
    style: {
      fontSize: 18,
      color: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0.6,
      bottomOffset: 24,
    },
  }}
/>
```

## Safety & limitations
- Cue text strips HTML tags and never executes scripts or arbitrary HTML.
- External subtitle overlays cannot render inside OS-managed Picture-in-Picture windows.
