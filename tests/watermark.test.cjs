const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

const api = {};
new Function(
  'exports',
  ts.transpile(fs.readFileSync(require.resolve('../src/watermark.ts'), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  })
)(api);

test('watermark opacity and interval clamp to safe ranges', () => {
  assert.equal(api.clampOpacity(undefined), 0.35);
  assert.equal(api.clampOpacity(-0.4), 0);
  assert.equal(api.clampOpacity(1.7), 1);
  assert.equal(api.clampOpacity(0.3), 0.3);

  assert.equal(api.normalizeInterval(undefined), 10000);
  assert.equal(api.normalizeInterval(100), 10000);
  assert.equal(api.normalizeInterval(4500), 4500);
});

test('safe bounds exclude control bars and honor safe-area insets', () => {
  const controlled = api.computeSafeBounds(800, 400, { top: 20, bottom: 24, left: 44, right: 44 }, true, true);
  assert.ok(controlled.top >= 20 + 12 + 24);
  assert.ok(controlled.left === 44 + 12);
  assert.ok(controlled.height < 400 - 20 - 24 - 24);

  const headless = api.computeSafeBounds(800, 400, { top: 20, bottom: 24, left: 44, right: 44 }, false, false);
  assert.equal(headless.left, 12);
  assert.equal(headless.top, 12);
  assert.equal(headless.width, 800 - 24);
  assert.equal(headless.height, 400 - 24);
});

test('fixed positions place watermarks inside safe bounds for corners, center, and custom coords', () => {
  const bounds = { left: 20, top: 60, width: 300, height: 140 };
  const size = { width: 80, height: 30 };

  assert.deepEqual(api.computeFixedPosition('top-left', bounds, size), { x: 20, y: 60 });
  assert.deepEqual(api.computeFixedPosition('top-right', bounds, size), { x: 240, y: 60 });
  assert.deepEqual(api.computeFixedPosition('bottom-left', bounds, size), { x: 20, y: 170 });
  assert.deepEqual(api.computeFixedPosition('bottom-right', bounds, size), { x: 240, y: 170 });
  assert.deepEqual(api.computeFixedPosition('center', bounds, size), { x: 130, y: 115 });
  assert.deepEqual(api.computeFixedPosition({ x: 999, y: -10 }, bounds, size), { x: 240, y: 60 });
});

test('floating positions remain inside safe bounds across portrait and fullscreen dimensions', () => {
  const portraitBounds = api.computeSafeBounds(360, 202, undefined, true, true);
  const fullBounds = api.computeSafeBounds(844, 390, { top: 0, bottom: 21, left: 47, right: 47 }, true, true);
  const size = api.estimateWatermarkSize({ type: 'text', text: 'User ID: 123456', fontSize: 14 });

  for (const bounds of [portraitBounds, fullBounds]) {
    let prev;
    for (let i = 0; i < 25; i++) {
      const pt = api.pickRandomPosition(bounds, size, prev);
      assert.ok(pt.x >= bounds.left && pt.x <= bounds.left + Math.max(0, bounds.width - size.width));
      assert.ok(pt.y >= bounds.top && pt.y <= bounds.top + Math.max(0, bounds.height - size.height));
      prev = pt;
    }
  }
});

test('tiled mode generates multiple staggered positions within bounds', () => {
  const bounds = api.computeSafeBounds(800, 400, undefined, true, true);
  const size = { width: 90, height: 24 };
  const tiles = api.computeTilePositions(bounds, size, 64);
  assert.ok(tiles.length > 3);
  for (const pt of tiles) {
    assert.ok(pt.x >= bounds.left && pt.x < bounds.left + bounds.width);
    assert.ok(pt.y >= bounds.top && pt.y < bounds.top + bounds.height);
  }
});
