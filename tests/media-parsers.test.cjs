const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

function load(relPath, modules = {}) {
  const output = {};
  const code = ts.transpile(fs.readFileSync(require.resolve('../src/' + relPath), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  });
  new Function('exports', 'require', code)(output, (key) => modules[key]);
  return output;
}

const spriteParser = load('thumbnails/SpriteParser.ts');
const thumbCacheMod = load('thumbnails/ThumbnailCache.ts');
const vttSubMod = load('subtitles/VttParser.ts', {
  '../thumbnails/SpriteParser': spriteParser,
});
const srtSubMod = load('subtitles/SrtParser.ts', {
  '../thumbnails/SpriteParser': spriteParser,
  './VttParser': vttSubMod,
});

test('WebVTT thumbnail parser handles sprites, relative URLs, gaps, malformed cues, and end boundaries', () => {
  const vtt = `WEBVTT

NOTE comment ignored

00:00:00.000 --> 00:00:05.000
sprites/sheet1.jpg#xywh=0,0,160,90

bad-cue-line
still-bad

00:00:10.500 --> 00:00:15.000
https://cdn.example/thumb.jpg#xywh=160,90,160,90
`;
  const cues = spriteParser.parseThumbnailVtt(vtt, 'https://media.example/video/thumbs.vtt');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].uri, 'https://media.example/video/sprites/sheet1.jpg');
  assert.deepEqual(cues[0].sprite, { x: 0, y: 0, width: 160, height: 90 });

  // Inside cue 0
  assert.equal(spriteParser.findThumbnailCue(cues, 2.5).uri, cues[0].uri);
  // Gap between 5.0 and 10.5 returns null
  assert.equal(spriteParser.findThumbnailCue(cues, 7.0), null);
  // End-of-video boundary inclusive on last cue
  assert.equal(spriteParser.findThumbnailCue(cues, 15.0).uri, cues[1].uri);
});

test('ThumbnailCache enforces LRU capacity, deduplicates concurrent fetches, and discards stale generations', async () => {
  const cache = new thumbCacheMod.ThumbnailCache(2);
  let fetchCount = 0;
  const loader = async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { uri: 'https://example.com/1.jpg' };
  };

  const [a, b] = await Promise.all([cache.resolve('k1', loader), cache.resolve('k1', loader)]);
  assert.equal(fetchCount, 1);
  assert.equal(a.uri, b.uri);

  cache.setSync('k2', { uri: 'u2' });
  cache.setSync('k3', { uri: 'u3' });
  // k1 was evicted because capacity=2
  assert.equal(cache.getSync('k1'), undefined);
  assert.equal(cache.getSync('k3').uri, 'u3');

  // Stale generation discard
  const pending = cache.resolve('k4', async () => {
    await new Promise((r) => setTimeout(r, 15));
    return { uri: 'stale' };
  });
  cache.invalidateAll();
  assert.equal(await pending, null);
  assert.equal(cache.getSync('k4'), undefined);
});

test('Subtitle VTT and SRT parsers sanitize tags, handle overlapping cues, Hindi/RTL, and sync offset', () => {
  const vtt = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
<b>Hello</b> <script>alert(1)</script>world

2
00:00:02.000 --> 00:00:05.000
नमस्ते दुनिया &amp; مرحبا
`;
  const vttCues = vttSubMod.parseVttSubtitles(vtt);
  assert.equal(vttCues.length, 2);
  assert.equal(vttCues[0].text, 'Hello alert(1)world');
  assert.equal(vttCues[1].text, 'नमस्ते दुनिया & مرحبا');

  const active = vttSubMod.activeCuesAt(vttCues, 2.5, 0);
  assert.equal(active.length, 2);

  // Offset +1.0s shifts cues later -> at position 1.5s (1.5 - 1.0 = 0.5s), not active yet
  assert.equal(vttSubMod.activeCuesAt(vttCues, 1.5, 1.0).length, 0);

  const srt = `1
00:00:01,250 --> 00:00:03,750
First line
Second line

malformed block

2
00:00:04,000 --> 00:00:06,000
<i>Last cue</i>
`;
  const srtCues = srtSubMod.parseSrtSubtitles(srt);
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].text, 'First line\nSecond line');
  assert.equal(srtCues[1].text, 'Last cue');
});
