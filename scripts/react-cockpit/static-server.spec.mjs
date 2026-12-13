import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

test('the local rendering server has no runtime or fixture execution endpoints', async (t) => {
  const child = spawn(
    process.execPath,
    ['scripts/react-cockpit/serve.mjs', 'render-spec-rendering', '--no-parent'],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
    }
  );
  let diagnostic = '';
  child.stderr.on('data', (bytes) => {
    diagnostic += bytes.toString();
  });
  t.after(async () => {
    child.kill();
    if (child.exitCode === null)
      await new Promise((resolve) => child.once('exit', resolve));
  });
  const origin = 'http://127.0.0.1:4614';
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(origin, {
        redirect: 'manual',
        signal: AbortSignal.timeout(1000),
      });
      if (response.status === 302) {
        ready = true;
        break;
      }
    } catch {
      /* Wait only for this owned server's listener. */
    }
    if (child.exitCode !== null) throw Error(diagnostic);
    await delay(20);
  }
  assert.ok(ready, diagnostic || 'Owned static listener did not start');
  for (const path of [
    '/api/native/threads',
    '/developer-api/native/threads',
    '/__reset',
    '/__release',
    '/__requests',
    '/__lifetime',
    '/__captures',
    '/__graph-proof',
    '/__release-history',
    '/__history/hold',
    '/__fail-create',
  ]) {
    const response = await fetch(origin + path, {
      signal: AbortSignal.timeout(1000),
    });
    assert.equal(response.status, 404, 'No static runtime endpoint: ' + path);
  }
  for (const path of [
    '/api/native/threads',
    '/developer-api/native/threads',
    '/render/spec-rendering/react/',
  ]) {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ thread_id: 'must-not-create' }),
      signal: AbortSignal.timeout(1000),
    });
    assert.equal(
      response.status,
      405,
      'Static endpoints reject execution methods: ' + path
    );
    assert.equal(response.headers.get('allow'), 'GET, HEAD');
  }
});

test('a missing build answers 503 with the build command and keeps serving', async (t) => {
  if (existsSync('dist/cockpit/chat/messages/react/index.html')) {
    t.skip('cockpit-chat-messages-react is built in this checkout');
    return;
  }
  const child = spawn(
    process.execPath,
    ['scripts/react-cockpit/serve.mjs', 'chat-messages', '--no-parent'],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  let diagnostic = '';
  child.stderr.on('data', (bytes) => {
    diagnostic += bytes.toString();
  });
  t.after(async () => {
    child.kill();
    if (child.exitCode === null)
      await new Promise((resolve) => child.once('exit', resolve));
  });
  const origin = 'http://127.0.0.1:4620';
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(origin, {
        redirect: 'manual',
        signal: AbortSignal.timeout(1000),
      });
      if (response.status === 302) {
        ready = true;
        break;
      }
    } catch {
      /* Wait only for this owned server's listener. */
    }
    if (child.exitCode !== null) throw Error(diagnostic);
    await delay(20);
  }
  assert.ok(ready, diagnostic || 'Owned static listener did not start');
  for (const path of [
    '/chat/messages/react/',
    '/chat/messages/react/assets/index.js',
    '/chat/messages/react/',
  ]) {
    const response = await fetch(origin + path, {
      signal: AbortSignal.timeout(1000),
    });
    assert.equal(response.status, 503, path);
    assert.match(response.headers.get('content-type'), /^text\/plain/);
    const body = await response.text();
    assert.match(body, /dist\/cockpit\/chat\/messages\/react/);
    assert.match(body, /npx nx build cockpit-chat-messages-react/);
  }
  assert.equal(child.exitCode, null, diagnostic || 'Server exited');
});
