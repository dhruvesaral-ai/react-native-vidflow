const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

function load(relPath) {
  const output = {};
  const code = ts.transpile(fs.readFileSync(require.resolve('../src/' + relPath), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  });
  new Function('exports', 'require', code)(output, () => ({}));
  return output;
}

const playlistMod = load('playback/PlaylistManager.ts');
const loopMod = load('playback/LoopManager.ts');

const sampleItems = [
  { id: 'v1', title: 'One' },
  { id: 'v2', title: 'Two' },
  { id: 'v3', title: 'Three' },
  { id: 'v4', title: 'Four' },
];

test('playlist navigation, repeat modes, and end-of-playlist termination', () => {
  const p = new playlistMod.PlaylistController({ items: sampleItems, repeatMode: 'off' });
  assert.equal(p.currentItem.id, 'v1');
  assert.equal(p.next(), 1);
  assert.equal(p.next(), 2);
  assert.equal(p.next(), 3);
  assert.equal(p.next(), null); // Stops at end when repeat off
  assert.equal(p.previous(), 2);

  p.repeatMode = 'one';
  assert.equal(p.next(), 2);

  p.repeatMode = 'all';
  p.playAt(3);
  assert.equal(p.next(), 0);
  assert.equal(p.previous(), 3);
});

test('playlist shuffle preserves history and handles add, remove, move, clear', () => {
  const p = new playlistMod.PlaylistController({ items: sampleItems, shuffle: true });
  const first = p.currentIndex;
  const second = p.next();
  assert.notEqual(second, null);
  assert.equal(p.previous(), first);

  p.add({ id: 'v5', title: 'Five' });
  assert.equal(p.items.length, 5);
  assert.ok(p.move(4, 1));
  assert.equal(p.items[1].id, 'v5');
  assert.ok(p.remove('v5'));
  assert.equal(p.items.length, 4);
  p.clear();
  assert.equal(p.currentIndex, -1);
  assert.equal(p.items.length, 0);
});

test('A-B repeat validates boundaries, rejects non-seekable live streams, and prevents infinite loops', () => {
  assert.equal(loopMod.validateLoopRange(-1, 10, { duration: 60 }).valid, false);
  assert.equal(loopMod.validateLoopRange(20, 10, { duration: 60 }).valid, false);
  assert.equal(loopMod.validateLoopRange(10, 10.2, { duration: 60, minDuration: 0.5 }).valid, false);
  assert.equal(loopMod.validateLoopRange(10, NaN, { duration: 60 }).valid, false);
  assert.equal(loopMod.validateLoopRange(10, 90, { duration: 60 }).valid, false);
  assert.equal(
    loopMod.validateLoopRange(10, 20, { isLive: true, liveSeekable: false }).valid,
    false
  );

  const valid = loopMod.validateLoopRange(10, 30, { duration: 60 });
  assert.equal(valid.valid, true);

  const ctrl = new loopMod.LoopController();
  ctrl.configure({ mode: 'range', start: 10, end: 20, count: 2, pauseOnComplete: true }, 60);
  assert.equal(ctrl.handleBoundaryReached(1000), 'repeat');
  // Rapid duplicate call within 250ms guard is ignored
  assert.equal(ctrl.handleBoundaryReached(1100), 'ignore');
  // Second completion reaches count=2
  assert.equal(ctrl.handleBoundaryReached(1500), 'complete');
});
