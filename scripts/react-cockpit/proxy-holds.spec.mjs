import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createAgUiProxy } from './ag-ui-proxy.mjs';
import { createLanggraphProxy } from './langgraph-proxy.mjs';

// The browser can leave, or a test can release a hold, while the real server
// is still answering. These upstreams answer only when the test lets them.
const listen = async (t, handler) => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
};

async function start(t, createProxy, contentType, body) {
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  let arrived;
  const reached = new Promise((resolve) => { arrived = resolve; });
  let dropped = false;
  const upstream = await listen(t, async (request, response) => {
    request.resume();
    response.on('close', () => { dropped = !response.writableFinished; });
    if (request.method === 'GET' && /\/threads\/t$/.test(request.url) && contentType === 'text/event-stream')
      return void response.end('{}');
    arrived();
    await answered;
    response.writeHead(200, { 'content-type': contentType });
    response.write(body);
    if (contentType !== 'text/event-stream') response.end();
  });
  const handle = createProxy(upstream);
  const origin = await listen(t, (request, response) =>
    void handle(request, response, new URL(request.url, 'http://localhost').pathname));
  return {
    answer,
    reached,
    dropped: () => dropped,
    post: (path, init) => fetch(origin + path, { method: 'POST', body: '{}', ...init }),
    get: (path) => fetch(origin + path),
    lifetime: async () => (await fetch(origin + '/__lifetime')).json(),
  };
}

const until = async (check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return true;
    await delay(10);
  }
  return false;
};
const langgraph = (upstream) => createLanggraphProxy({ upstream });
const agUi = (upstream) => createAgUiProxy({ upstream, agentPaths: ['/agent'] });

for (const { name, hold, release, field, send } of [
  { name: 'history', hold: '/__hold/history', release: '/__release-history', field: 'activeHistory', send: (proxy, init) => proxy.post('/api/threads/t/history', init) },
  { name: 'title', hold: '/__hold/title', release: '/__release-title', field: 'activeTitle', send: (proxy, init) => proxy.post('/api/threads/t', { ...init, method: 'GET', body: undefined }) },
  { name: 'checkpoint state', hold: '/__hold/state', release: '/__release-state', field: 'activeState', send: (proxy, init) => proxy.post('/api/threads/t/state/checkpoint', init) },
  { name: 'state write', hold: '/__hold/state-write', release: '/__release', field: 'activeStateWrite', send: (proxy, init) => proxy.post('/api/threads/t/state', init) },
]) {
  const body = name === 'history' ? '[]' : '{}';
  test(`a page that leaves before the server answers does not stay held: ${name}`, async (t) => {
    const proxy = await start(t, langgraph, 'application/json', body);
    await proxy.post(hold);
    const leaving = new AbortController();
    const pending = send(proxy, { signal: leaving.signal }).catch(() => undefined);
    await proxy.reached;
    leaving.abort();
    await pending;
    assert.ok(await until(async () => (await proxy.lifetime()).openResponses === 0));
    proxy.answer();
    await delay(50);
    assert.equal((await proxy.lifetime())[field], false);
  });

  test(`a release sent before the server answers is kept: ${name}`, async (t) => {
    const proxy = await start(t, langgraph, 'application/json', body);
    await proxy.post(hold);
    const pending = send(proxy, { signal: AbortSignal.timeout(2000) });
    await proxy.reached;
    assert.equal((await proxy.lifetime())[field], true);
    await proxy.post(release);
    proxy.answer();
    assert.equal((await pending).status, 200);
    assert.equal((await proxy.lifetime())[field], false);
  });
}

for (const { name, create, path, field, event } of [
  { name: 'LangGraph', create: langgraph, path: '/api/threads/t/runs/stream', field: 'activeStream', event: 'event: metadata\ndata: {"run_id":"r"}\n\n' },
  { name: 'AG-UI', create: agUi, path: '/agent', field: 'active', event: 'data: {"type":"RUN_STARTED"}\n\n' },
]) {
  test(`a page that leaves before the stream opens closes it and holds nothing: ${name}`, async (t) => {
    const proxy = await start(t, create, 'text/event-stream', event);
    await proxy.post('/__hold/stream', { body: JSON.stringify({ immediate: true, afterType: 'RUN_STARTED' }) });
    const leaving = new AbortController();
    const pending = proxy.post(path, { signal: leaving.signal }).catch(() => undefined);
    await proxy.reached;
    leaving.abort();
    await pending;
    assert.ok(await until(async () => (await proxy.lifetime()).openResponses === 0));
    proxy.answer();
    assert.ok(await until(proxy.dropped), 'the server stream is closed');
    assert.equal((await proxy.lifetime())[field], false);
  });
}
