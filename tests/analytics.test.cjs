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

const watchedRanges = load('analytics/WatchedRanges.ts');
const trackerMod = load('analytics/WatchTimeTracker.ts', {
  './WatchedRanges': watchedRanges,
});
const milestonesMod = load('analytics/Milestones.ts');
const queueMod = load('analytics/EventQueue.ts');
const engineMod = load('analytics/AnalyticsEngine.ts', {
  './EventQueue': queueMod,
  './Milestones': milestonesMod,
  './WatchTimeTracker': trackerMod,
});

function fakeClock(initial = 0) {
  let nowMs = initial;
  return {
    now: () => nowMs,
    advance: (sec) => {
      nowMs += sec * 1000;
    },
  };
}

test('watched ranges merge overlapping and adjacent segments and bound memory', () => {
  const merged = watchedRanges.mergeWatchRanges([
    { start: 10, end: 25 },
    { start: 0, end: 10.1 },
    { start: 20, end: 30 },
    { start: 50, end: 60 },
  ]);
  assert.deepEqual(merged, [
    { start: 0, end: 30 },
    { start: 50, end: 60 },
  ]);
  assert.equal(watchedRanges.totalUniqueWatched(merged), 40);

  // Stress test excessive disjoint seeks (>500 intervals) stays bounded <= 500
  let many = [];
  for (let i = 0; i < 650; i++) {
    many.push({ start: i * 10, end: i * 10 + 2 });
  }
  const bounded = watchedRanges.mergeWatchRanges(many);
  assert.ok(bounded.length <= 500);
});

test('Example 1: 60s at 2x speed yields 60s actual, 120s content, 120s unique', () => {
  const clk = fakeClock();
  const t = new trackerMod.WatchTimeTracker({ clock: clk.now });
  t.setSpeed(2);
  t.onStateChange(true, 0);
  clk.advance(60);
  t.onProgress(120);
  const m = t.getMetrics(300);
  assert.equal(m.watchTime, 60);
  assert.equal(m.contentWatchTime, 120);
  assert.equal(m.uniqueWatchTime, 120);
  assert.equal(m.rewatchedTime, 0);
  assert.equal(m.completionPercentage, 40);
});

test('Example 2: watching 0-60s twice yields 120s actual, 60s unique, 60s rewatched', () => {
  const clk = fakeClock();
  const t = new trackerMod.WatchTimeTracker({ clock: clk.now });
  t.onStateChange(true, 0);
  clk.advance(60);
  t.onProgress(60);
  t.onSeek(0);
  clk.advance(60);
  t.onProgress(60);
  const m = t.getMetrics(120);
  assert.equal(m.watchTime, 120);
  assert.equal(m.contentWatchTime, 120);
  assert.equal(m.uniqueWatchTime, 60);
  assert.equal(m.rewatchedTime, 60);
  assert.equal(m.completionPercentage, 50);
});

test('Example 3-5: forward seek, pause, and buffering do not count as watched', () => {
  const clk = fakeClock();
  const t = new trackerMod.WatchTimeTracker({ clock: clk.now });
  t.onStateChange(true, 0);
  clk.advance(10);
  t.onProgress(10);

  // Seek from 10s -> 300s (290s skipped)
  t.onSeek(300);
  // Pause for 5 minutes
  t.onStateChange(false, 300);
  clk.advance(300);
  // Resume and buffer for 30s
  t.onStateChange(false, 300);
  clk.advance(30);
  t.onStateChange(true, 300);
  clk.advance(20);
  t.onProgress(320);

  const m = t.getMetrics(600);
  assert.equal(m.watchTime, 30);
  assert.equal(m.uniqueWatchTime, 30);
  assert.deepEqual(m.watchedRanges, [
    { start: 0, end: 10 },
    { start: 300, end: 320 },
  ]);
  assert.equal(m.maxPositionReached, 320);
});

test('background audio policy excludes background watch time when configured false', () => {
  const clk = fakeClock();
  const t = new trackerMod.WatchTimeTracker({ clock: clk.now, countBackgroundAudio: false });
  t.onStateChange(true, 0);
  clk.advance(10);
  t.onProgress(10);
  t.setBackgroundAudioActive(true);
  clk.advance(20);
  t.onProgress(30);
  t.setBackgroundAudioActive(false);
  assert.equal(t.getMetrics(100).watchTime, 10);
});

test('analytics milestones deduplicate, live streams skip VOD completion, and sensitive data is redacted', async () => {
  const clk = fakeClock();
  const received = [];
  const engine = new engineMod.AnalyticsEngine('android', clk.now);
  engine.configure({
    enabled: true,
    mediaId: 'lesson_1',
    milestones: [25, 50, 100],
    batchSize: 2,
    maxQueueSize: 50,
    metadata: { token: 'secret-token', course: 'math' },
    onEvent: (ev) => {
      received.push(ev);
    },
  });

  engine.startSession('lesson_1', 'hls');
  engine.onReadyOrPlaying(true, 0, 100, false);
  clk.advance(30);
  engine.onProgress(30, 100, false);
  clk.advance(5);
  engine.onProgress(35, 100, false);
  await engine.flush();

  const milestoneEvents = received.filter((e) => e.type === 'milestone');
  assert.equal(milestoneEvents.length, 1);
  assert.equal(milestoneEvents[0].data.milestone, 25);
  assert.equal(received[0].metadata.token, '[REDACTED]');
  assert.equal(received[0].metadata.course, 'math');

  // Live stream must report 0% completion
  engine.reset('live_1');
  engine.onReadyOrPlaying(true, 50, 0, true);
  clk.advance(20);
  engine.onProgress(70, 0, true);
  assert.equal(engine.getSnapshot().completionPercentage, 0);
});

test('restored coverage merges with recent history without adding wall time', () => {
  const engine = new engineMod.AnalyticsEngine('android');
  engine.configure({enabled:true});
  engine.startSession('A','hls');
  engine.restoreWatchedRanges([{start:0,end:30}]);
  engine.restoreWatchedRanges([{start:20,end:50}]);
  assert.deepEqual(engine.getSnapshot().watchedRanges, [{start:0,end:50}]);
  assert.equal(engine.getSnapshot().watchTime, 0);
  engine.startSession('B','hls');
  assert.deepEqual(engine.getSnapshot().watchedRanges, []);
});
