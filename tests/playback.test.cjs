const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const api = {};
new Function(
  'exports',
  ts.transpile(fs.readFileSync(require.resolve('../src/playback.ts'), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  })
)(api);

test('timeline handles long lessons, unknown durations and boundaries', () => {
  assert.deepEqual([0, 59.9, 60, 3600, NaN, Infinity, -1].map(api.clock), [
    '00:00',
    '00:59',
    '01:00',
    '1:00:00',
    '00:00',
    '00:00',
    '00:00',
  ]);
});
test('seeking and gesture levels stay in range', () => {
  assert.equal(api.clamp(-3, 45), 0);
  assert.equal(api.clamp(62, 45), 45);
  assert.equal(api.clamp(1.3), 1);
});
test('quality comes only from available variants', () => {
  assert.deepEqual(api.resolutions([720, 1080, 1080, -1, 0, 480, NaN]), [1080, 720, 480]);
  assert.deepEqual(api.resolutions([]), []);
});
test('chapter positions are sorted, unique and inside duration', () => {
  const chapters = [23, -1, 100, 23, 1, 20].map((time) => ({ time, title: 'Lesson' }));
  assert.deepEqual(
    api.chaptersFor(chapters, 100).map((c) => c.time),
    [1, 20, 23]
  );
  assert.equal(chapters[0].time, 23);
  assert.deepEqual(api.chaptersFor(chapters, 0), []);
});
test('all eight requested speed presets are available', () => {
  assert.deepEqual(api.speeds, [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
});
