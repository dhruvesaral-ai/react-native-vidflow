const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const seek = {};
new Function('exports', ts.transpile(fs.readFileSync(require.resolve('../src/playback/SeekSession.ts'), 'utf8'),
  {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}))(seek);
const {nextSeek, reconcileSeek, expireSeek, seekBounds, seekPosition, displayPosition} = seek;
const idle = nextSeek(undefined, 'A', '');
const sample = (settledSeekId, state='playing', sourceId='A') => ({sourceId, settledSeekId, state});

test('drag owns the thumb across native progress including a drag to zero', () => {
  for (const actual of [20,21,22]) {
    assert.equal(displayPosition(actual, 85, 50),85);
    assert.equal(displayPosition(actual, 0),0);
    assert.equal(displayPosition(actual, undefined, 0),0);
  }
});
test('terminating a gesture restores outstanding seek or current playback', () => {
  assert.equal(displayPosition(14, undefined, 90),90);
  assert.equal(displayPosition(14),14);
});
test('tap and drag map exact endpoints and clamp out-of-bounds gestures', () => {
  const range = seekBounds({duration:80});
  assert.deepEqual([-10,0,75,100,120].map(x => seekPosition(x,100,range)),[0,0,60,80,80]);
});
test('restricted live timeline uses its DVR origin; nonseekable live is empty', () => {
  const live = {isLive:true, seekableStart:900, seekableEnd:960};
  assert.equal(seekPosition(50,100,seekBounds({duration:0, live})),930);
  const disabled = seekBounds({duration:500, live:{...live,seekableEnd:0}});
  assert.equal(disabled.start, disabled.end);
});
for (const state of ['playing','paused','buffering']) {
  test('forward and backward seeks wait for native settlement while '+state, () => {
    let current = idle;
    for (const [id,target] of [['1',90],['2',12],['3',0]]) {
      const previous = current.settled;
      current = nextSeek(current,'A',id+':'+target);
      assert.equal(current.request,'A:'+id+':'+target);
      assert.equal(reconcileSeek(current,sample(previous,state)).pending,target);
      const acknowledged = reconcileSeek(current,sample(id,state));
      assert.equal(acknowledged.pending,undefined);
      assert.equal(reconcileSeek(acknowledged,sample(previous,state)),null);
      current = acknowledged;
    }
  });
}
test('newest seek wins even if an older completion arrives before or after it', () => {
  const a = nextSeek(idle,'A','1:74');
  const b = nextSeek(a,'A','2:7');
  assert.equal(reconcileSeek(b,sample('1')),null);
  assert.equal(reconcileSeek(b,sample('1','error')),null);
  assert.equal(expireSeek(b,a.request),b);
  assert.equal(reconcileSeek(b,sample('','ended')),null);
  const done = reconcileSeek(b,sample('2'));
  assert.equal(done.pending,undefined);
  assert.equal(reconcileSeek(done,sample('1')),null);
});
test('source replacement discards pending command and late events, including errors', () => {
  const a = nextSeek(idle,'A','1:74');
  const b = nextSeek(a,'B','1:74');
  assert.equal(b.request,'');
  assert.equal(b.pending,undefined);
  assert.equal(reconcileSeek(b,sample('1','error')),null);
  assert.equal(nextSeek(a,'B','2:5').request,'B:2:5');
});
test('failure and timeout unlock without preventing later playback or new seeks', () => {
  const a = nextSeek(idle,'A','1:45');
  assert.equal(reconcileSeek(a,sample('1','error')).pending,undefined);
  const expired = expireSeek(a,a.request);
  assert.equal(expired.pending,undefined);
  assert.ok(reconcileSeek(expired,sample('')));
  const late = reconcileSeek(expired,sample('1'));
  assert.equal(late.pending,undefined);
  assert.equal(nextSeek(late,'A','2:19').pending,19);
});
test('preparation and buffering do not drop an early request', () => {
  const early = nextSeek(undefined,'A','1:10');
  for (const stage of ['loading','buffering','ready']) {
    assert.equal(reconcileSeek(early,sample('',stage)),early);
  }
  assert.equal(reconcileSeek(early,sample('1','paused')).pending,undefined);
});
