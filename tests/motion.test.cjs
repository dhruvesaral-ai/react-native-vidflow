const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const motion = {};
new Function('exports', ts.transpile(fs.readFileSync(require.resolve('../src/motion.ts'), 'utf8'),
  {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}))(motion);
const {timelineMotion, verticalLevel} = motion;

test('timeline moves at playback speed between samples and stops near the next sample', () => {
  for (const speed of [0.25, 1, 1.5, 2, 3]) {
    const {from, to, ms} = timelineMotion(20, 100, speed, 1000);
    assert.equal(from, 0.2);
    assert.ok(Math.abs((to - from) * 100 - ms * speed / 1000) < 1e-8);
    assert.equal(ms, 1350);
  }
});
test('paused, dragging and missing duration have no predicted travel', () => {
  assert.deepEqual(timelineMotion(12, 24, 0, 1000), {from:0.5, to:0.5, ms:0});
  assert.deepEqual(timelineMotion(0, 0, 1, 1000), {from:0, to:0, ms:0});
});
test('playhead never travels beyond duration', () => {
  const end = timelineMotion(99, 100, 2, 1000);
  assert.equal(end.to, 1);
  assert.ok(Math.abs(end.ms - 500) < 0.001);
});
test('brightness and volume begin without a jump and clamp on long drags', () => {
  assert.equal(verticalLevel(0.5, 8, 200), 0.5);
  assert.equal(verticalLevel(0.5, 44, 200), 0.75);
  assert.equal(verticalLevel(0.5, -44, 200), 0.25);
  assert.equal(verticalLevel(0.5, -500, 200), 0);
  assert.equal(verticalLevel(0.5, 500, 200), 1);
});
