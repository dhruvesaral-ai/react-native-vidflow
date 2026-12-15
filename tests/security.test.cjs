const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

function load(name, modules = {}) {
  const output = {};
  const code = ts.transpile(fs.readFileSync(require.resolve('../src/' + name + '.ts'), 'utf8'), {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  });
  new Function('exports', 'require', code)(output, (key) => modules[key]);
  return output;
}

const security = load('security');
const source = load('source');

test('all security protections are disabled by default', () => {
  assert.deepEqual(security.resolveSecurityPolicy(), {
    preventScreenshots: false,
    preventScreenRecording: false,
    protectAppSwitcher: false,
    allowExternalDisplay: true,
    allowAirPlay: true,
    captureAction: 'pause',
    expirationWarningSeconds: 0,
  });
});

test('security policy forwards capture, external display, AirPlay and warning threshold', () => {
  const policy = security.resolveSecurityPolicy(
    {
      preventScreenshots: true,
      preventScreenRecording: true,
      protectAppSwitcher: true,
      allowExternalDisplay: false,
      allowAirPlay: false,
      captureAction: 'obscure',
    },
    { expirationWarningSeconds: 300.9 }
  );
  assert.deepEqual(policy, {
    preventScreenshots: true,
    preventScreenRecording: true,
    protectAppSwitcher: true,
    allowExternalDisplay: false,
    allowAirPlay: false,
    captureAction: 'obscure',
    expirationWarningSeconds: 300,
  });
});

test('evaluateSecurityBlock respects captureAction pause, obscure, and none', () => {
  const state = { ...security.idleSecurityState, screenCaptured: true };

  const pausePolicy = security.resolveSecurityPolicy({ preventScreenRecording: true, captureAction: 'pause' });
  const pauseBlock = security.evaluateSecurityBlock(pausePolicy, state);
  assert.equal(pauseBlock.blocked, true);
  assert.equal(pauseBlock.shouldPause, true);
  assert.equal(pauseBlock.shouldObscure, true);
  assert.equal(pauseBlock.reason, 'screen_recording');

  const obscurePolicy = security.resolveSecurityPolicy({ preventScreenRecording: true, captureAction: 'obscure' });
  const obscureBlock = security.evaluateSecurityBlock(obscurePolicy, state);
  assert.equal(obscureBlock.blocked, true);
  assert.equal(obscureBlock.shouldPause, false);
  assert.equal(obscureBlock.shouldObscure, true);

  const nonePolicy = security.resolveSecurityPolicy({ preventScreenRecording: true, captureAction: 'none' });
  assert.equal(security.evaluateSecurityBlock(nonePolicy, state).blocked, false);
});

test('evaluateSecurityBlock prioritizes expired licenses and supports custom messages', () => {
  const policy = security.resolveSecurityPolicy({
    preventScreenRecording: true,
    allowExternalDisplay: false,
    captureAction: 'none',
  });
  const block = security.evaluateSecurityBlock(
    policy,
    { ...security.idleSecurityState, screenCaptured: true, licenseExpired: true },
    { license_expired: 'Please renew your rental.' }
  );
  assert.equal(block.blocked, true);
  assert.equal(block.reason, 'license_expired');
  assert.equal(block.shouldPause, true);
  assert.equal(block.message, 'Please renew your rental.');
});

test('external display and AirPlay violations trigger only when restricted', () => {
  const allowed = security.resolveSecurityPolicy({ allowExternalDisplay: true, allowAirPlay: true });
  assert.equal(
    security.evaluateSecurityBlock(allowed, { ...security.idleSecurityState, externalDisplayConnected: true }).blocked,
    false
  );
  assert.equal(
    security.evaluateSecurityBlock(allowed, { ...security.idleSecurityState, airPlayActive: true }).blocked,
    false
  );

  const restricted = security.resolveSecurityPolicy({ allowExternalDisplay: false, allowAirPlay: false });
  assert.equal(
    security.evaluateSecurityBlock(restricted, { ...security.idleSecurityState, externalDisplayConnected: true }).reason,
    'external_display'
  );
  assert.equal(
    security.evaluateSecurityBlock(restricted, { ...security.idleSecurityState, airPlayActive: true }).reason,
    'airplay'
  );
});

test('classifyLicenseState handles valid, expiring, expired, and unknown durations', () => {
  assert.equal(security.classifyLicenseState(null, 300), 'unknown');
  assert.equal(security.classifyLicenseState(-1, 300), 'unknown');
  assert.equal(security.classifyLicenseState(0, 300), 'expired');
  assert.equal(security.classifyLicenseState(120, 300), 'expiring');
  assert.equal(security.classifyLicenseState(300, 300), 'expiring');
  assert.equal(security.classifyLicenseState(301, 300), 'valid');
  assert.equal(security.classifyLicenseState(50, 0), 'valid');
});

test('createRenewalGuard prevents concurrent and rapid duplicate renewal requests', async () => {
  const guard = security.createRenewalGuard(5000);
  let invocations = 0;
  const task = () =>
    new Promise((resolve) => {
      invocations += 1;
      setTimeout(() => resolve(true), 20);
    });

  const [a, b] = await Promise.all([guard.run(task), guard.run(task)]);
  assert.equal(a, true);
  assert.equal(b, true);
  assert.equal(invocations, 1);

  // Immediate duplicate call within cooldown is skipped unless forced.
  const skipped = await guard.run(task);
  assert.equal(skipped, false);
  assert.equal(invocations, 1);

  const forced = await guard.run(task, true);
  assert.equal(forced, true);
  assert.equal(invocations, 2);
});

test('VidFlowDownload.getLicenseStatus classifies clear, expiring, valid, and unknown downloads', async () => {
  const calls = [];
  const downloads = load('downloads', {
    react: {},
    'react-native': { Platform: { OS: 'android' } },
    './source': source,
    './security': security,
    './NativeVidFlowDownloads': {
      default: {
        async execute(command, payload) {
          const data = JSON.parse(payload);
          calls.push([command, data]);
          if (command === 'list') {
            return JSON.stringify([
              { videoId: 'clear_1', status: 'completed', protected: false, bytes: 10, totalBytes: 10 },
              { videoId: 'drm_expiring', status: 'completed', protected: true, bytes: 10, totalBytes: 10 },
              { videoId: 'drm_valid', status: 'completed', protected: true, bytes: 10, totalBytes: 10 },
            ]);
          }
          if (command === 'remaining') {
            return JSON.stringify(data.videoId === 'drm_expiring' ? 120 : 900);
          }
          return 'null';
        },
      },
    },
  }).VidFlowDownload;

  assert.deepEqual(await downloads.getLicenseStatus('missing', 300), {
    videoId: 'missing',
    status: 'unknown',
    remainingSeconds: null,
  });
  assert.deepEqual(await downloads.getLicenseStatus('clear_1', 300), {
    videoId: 'clear_1',
    status: 'clear',
    remainingSeconds: null,
  });
  assert.deepEqual(await downloads.getLicenseStatus('drm_expiring', 300), {
    videoId: 'drm_expiring',
    status: 'expiring',
    remainingSeconds: 120,
  });
  assert.deepEqual(await downloads.getLicenseStatus('drm_valid', 300), {
    videoId: 'drm_valid',
    status: 'valid',
    remainingSeconds: 900,
  });
  assert.equal(calls.filter((c) => c[0] === 'remaining').length, 2);
});
