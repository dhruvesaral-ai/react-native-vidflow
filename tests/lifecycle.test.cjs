const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const api = {};
new Function(
  'exports',
  ts.transpile(fs.readFileSync(require.resolve('../src/lifecycle.ts'), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  })
)(api);
const { policy, rotationTarget } = api;

test('existing players do not opt into PiP, audio or window changes', () => {
  assert.deepEqual(policy({}, true), {
    pip: false,
    autoPip: false,
    background: false,
    notification: false,
    immersive: false,
    orientation: 'auto',
  });
});
test('automatic entry requires PiP permission from the host', () => {
  assert.equal(
    policy({ pictureInPicture: { enabled: false, autoEnter: true } }, false).autoPip,
    false
  );
  const manual = policy({ pictureInPicture: { enabled: true } }, false);
  assert.ok(manual.pip && !manual.autoPip && !manual.background);
  assert.ok(policy({ pictureInPicture: { enabled: true, autoEnter: true } }, false).autoPip);
});
test('background controls default on only with background audio', () => {
  assert.ok(policy({ backgroundPlayback: { enabled: true } }, false).notification);
  assert.equal(
    policy({ backgroundPlayback: { enabled: false, showNotification: true } }, false).notification,
    false
  );
  assert.equal(
    policy({ backgroundPlayback: { enabled: true, showNotification: false } }, false).notification,
    false
  );
});
test('orientation and immersive requests are scoped to fullscreen', () => {
  const props = { fullscreenOptions: { immersive: true, orientation: 'portrait' } };
  assert.equal(policy(props, true).orientation, 'portrait');
  assert.ok(policy(props, true).immersive);
  assert.equal(policy(props, false).orientation, 'auto');
  assert.equal(policy(props, false).immersive, false);
});
test('rotation enters landscape and exits on portrait', () => {
  assert.equal(rotationTarget(false, true, false, true, false, 'auto'), true);
  assert.equal(rotationTarget(true, false, true, true, false, 'auto'), false);
});
test('PiP resize and disabled or locked rotation cannot change the host layout', () => {
  assert.equal(rotationTarget(false, true, false, true, true), undefined);
  assert.equal(rotationTarget(false, true, false, false, false), undefined);
  assert.equal(rotationTarget(true, false, true, true, false, 'landscape'), undefined);
  assert.equal(rotationTarget(false, false, true, true, false, 'auto'), undefined);
});
