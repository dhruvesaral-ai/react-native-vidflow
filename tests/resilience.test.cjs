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

const progressMod = load('playback/ProgressManager.ts');
const retryMod = load('playback/RetryManager.ts');
const netPolicyMod = load('network/NetworkPolicy.ts');
const tokenMod = load('network/TokenManager.ts');
const securityMod = load('security.ts');
const castMod = load('casting/CastingManager.ts', { '../security': securityMod });

test('progress storage scopes by accountId, resolves conflicts, validates revision, and omits tokens', async () => {
  const local = progressMod.createMemoryProgressStorage();
  const remote = progressMod.createMemoryProgressStorage();
  const mgr = new progressMod.ProgressManager();

  const cfgA = { mediaId: 'vid-1', accountId: 'user-a', storage: local, remoteStorage: remote, contentRevision: 'v2' };
  const cfgB = { mediaId: 'vid-1', accountId: 'user-b', storage: local, remoteStorage: remote };

  await mgr.save(cfgA, 42, 100);
  await mgr.save(cfgB, 10, 100);

  const aLoaded = await mgr.load(cfgA, 100);
  const bLoaded = await mgr.load(cfgB, 100);
  assert.equal(aLoaded.position, 42);
  assert.equal(bLoaded.position, 10);
  assert.equal('token' in aLoaded, false);

  // Content revision mismatch invalidates stale progress
  assert.equal(await mgr.load({ ...cfgA, contentRevision: 'v3' }, 100), null);

  // Clear user A leaves user B intact
  await mgr.clearUser('user-a', local);
  await mgr.clearUser('user-a', remote);
  assert.equal(await mgr.load(cfgA), null);
  assert.equal((await mgr.load(cfgB)).position, 10);
});

test('error classification separates permanent DRM/auth/security errors from retryable network errors', () => {
  const netErr = retryMod.classifyNativeError('ERROR_CODE_IO_NETWORK_CONNECTION_FAILED', 'android');
  assert.equal(netErr.category, 'NETWORK');
  assert.equal(netErr.recoverable, true);

  const drmErr = retryMod.classifyNativeError('ERROR_CODE_DRM_LICENSE_EXPIRED', 'android');
  assert.equal(drmErr.category, 'LICENSE_EXPIRED');
  assert.equal(drmErr.recoverable, false);

  const secErr = retryMod.classifyNativeError('SECURITY_POLICY_VIOLATION', 'ios');
  assert.equal(secErr.category, 'SECURITY_POLICY');
  assert.equal(secErr.recoverable, false);

  const coord = new retryMod.RetryCoordinator();
  assert.equal(coord.shouldSchedule(drmErr, { enabled: true, maxRetries: 3 }), false);
  assert.equal(coord.shouldSchedule(netErr, { enabled: true, maxRetries: 3 }), true);

  const d1 = retryMod.computeBackoffDelay(1, { initialDelayMs: 1000, maxDelayMs: 10000, backoffMultiplier: 2, jitter: false });
  const d2 = retryMod.computeBackoffDelay(2, { initialDelayMs: 1000, maxDelayMs: 10000, backoffMultiplier: 2, jitter: false });
  assert.equal(d1, 1000);
  assert.equal(d2, 2000);
});

test('network policy and buffer config validate constraints and respect manual selection', () => {
  const cellTarget = netPolicyMod.resolveNetworkTarget(
    { connected: true, type: 'cellular', metered: true },
    { enabled: true, wifiMaxHeight: 1080, cellularMaxHeight: 480, pauseOnCellular: true },
    0
  );
  assert.equal(cellTarget.maxHeight, 480);
  assert.equal(cellTarget.shouldPause, true);

  const manualOverride = netPolicyMod.resolveNetworkTarget(
    { connected: true, type: 'cellular', metered: true },
    { enabled: true, cellularMaxHeight: 480, respectManualSelection: true },
    720
  );
  assert.equal(manualOverride.maxHeight, 720);

  const buf = netPolicyMod.resolveBufferConfig({
    profile: 'custom',
    minBufferMs: 1000, // intentionally lower than bufferForPlaybackAfterRebufferMs to test clamping
    bufferForPlaybackMs: 2000,
    bufferForPlaybackAfterRebufferMs: 4000,
    maxBufferMs: 3000,
  });
  assert.ok(buf.minBufferMs >= buf.bufferForPlaybackAfterRebufferMs);
  assert.ok(buf.maxBufferMs >= buf.minBufferMs);
});

test('TokenManager deduplicates simultaneous requests and discards stale responses after source change', async () => {
  const mgr = new tokenMod.TokenManager();
  let calls = 0;
  mgr.configure({
    timeoutMs: 2000,
    getToken: async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { token: 'fresh-token', sourceUri: 'https://cdn.example/new.m3u8' };
    },
  });

  const [r1, r2] = await Promise.all([mgr.refresh('TOKEN_EXPIRING', 'm1'), mgr.refresh('TOKEN_EXPIRING', 'm1')]);
  assert.equal(calls, 1);
  assert.equal(r1.token, 'fresh-token');
  assert.equal(r2.token, 'fresh-token');

  // Stale response discarded if source switches while refresh is in flight
  const inFlight = mgr.refresh('AUTHORIZATION_FAILED', 'm1');
  mgr.onSourceChanged();
  assert.equal(await inFlight, null);
});

test('casting manager enforces security policy, blocks offline/DRM by default, and strips DRM', async () => {
  const policyRestricted = securityMod.resolveSecurityPolicy({ allowExternalDisplay: false, allowAirPlay: false });
  assert.equal(
    castMod.canCastSource({ type: 'mp4', uri: 'https://example.com/v.mp4' }, { enabled: true }, policyRestricted, 'chromecast').allowed,
    false
  );
  const policyOpen = securityMod.resolveSecurityPolicy();
  assert.equal(
    castMod.canCastSource({ type: 'offline', videoId: 'v1' }, { enabled: true }, policyOpen, 'chromecast').allowed,
    false
  );
  assert.equal(
    castMod.canCastSource(
      { type: 'dash', uri: 'https://example.com/v.mpd', drm: { type: 'widevine', licenseUrl: 'https://l.ex', token: 'sec' } },
      { enabled: true },
      policyOpen,
      'chromecast'
    ).allowed,
    false
  );
  const sanitized = castMod.sanitizeCastRequest({
    source: { type: 'mp4', uri: 'https://example.com/v.mp4', drm: { type: 'widevine', licenseUrl: 'https://l.ex', token: 'sec' } },
    title: 'Clear',
  });
  assert.equal(sanitized.source.drm, undefined);
});

test('outgoing progress stays bound to its original video, account and storage', async () => {
  const mgr = new progressMod.ProgressManager();
  const a = {enabled:true, mediaId:'A', accountId:'one', storage:progressMod.createMemoryProgressStorage()};
  const b = {...a, mediaId:'B', accountId:'two', storage:progressMod.createMemoryProgressStorage()};
  await mgr.save(b, 17, 100);
  const props = {...a};
  const saveA = mgr.sessionSaver(props);
  Object.assign(props, b);
  await saveA(45, 100, []);
  assert.equal((await mgr.load(a)).position, 45);
  assert.equal((await mgr.load(b)).position, 17);
});

test('old license renewal cannot apply credentials or release the next lock', async () => {
  const guard = securityMod.createRenewalGuard();
  let first, second, applied = false;
  const old = guard.run(async current => {
    await new Promise(resolve => {first = resolve;});
    if (current()) applied = true;
    return true;
  });
  guard.reset();
  const active = guard.run(() => new Promise(resolve => {second = resolve;}));
  first();
  assert.equal(await old, false);
  assert.equal(applied, false);
  assert.equal(guard.isPending(), true);
  second(true);
  assert.equal(await active, true);
});

test('HTTP status overrides generic platform errors', () => {
  for (const platform of ['android','ios']) {
    for (const httpStatus of [401,403]) {
      assert.equal(retryMod.classifyNativeError('PLAYBACK_FAILED', platform, {httpStatus}).category, 'AUTHENTICATION');
    }
    assert.equal(retryMod.classifyNativeError('ERROR_CODE_IO_BAD_HTTP_STATUS', platform, {httpStatus:404}).recoverable, false);
    assert.equal(retryMod.classifyNativeError('PLAYBACK_FAILED', platform, {httpStatus:503}).recoverable, true);
  }
});

test('short-lived and expired tokens never trigger immediate proactive refresh', () => {
  const mgr = new tokenMod.TokenManager();
  mgr.configure({getToken:async () => null});
  const original = global.setTimeout;
  const delays = [];
  try {
    global.setTimeout = (_, delay) => {delays.push(delay); return null;};
    for (const ms of [-1000, 3000, 60000]) mgr.scheduleProactive(Date.now()+ms, () => {});
  } finally { global.setTimeout = original; }
  assert.equal(delays.length, 1);
  assert.ok(delays[0] > 29000 && delays[0] <= 30000);
});

test('late token cleanup cannot clear a newer in-flight request', async () => {
  const mgr = new tokenMod.TokenManager();
  const requests = [];
  mgr.configure({getToken:() => new Promise(resolve => requests.push(resolve))});
  const old = mgr.refresh('AUTHORIZATION_FAILED');
  mgr.onSourceChanged();
  const current = mgr.refresh('AUTHORIZATION_FAILED');
  requests[0]({token:'old'});
  assert.equal(await old, null);
  const duplicate = mgr.refresh('AUTHORIZATION_FAILED');
  assert.equal(requests.length, 2);
  requests[1]({token:'new'});
  assert.deepEqual(await duplicate, await current);
});
