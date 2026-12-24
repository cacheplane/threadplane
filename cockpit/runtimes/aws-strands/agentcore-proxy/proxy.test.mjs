import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { createAgentCoreProxy, credentialsFromEnv, invocationUrl, runtimeSessionId } from './proxy.mjs';
import { signRequest } from './sigv4.mjs';

const ARN = 'arn:aws:bedrock-agentcore:us-east-2:111122223333:runtime/demo_agent-AbCdEf1234';
const ORIGIN = 'https://app.example.com';
const CREDENTIALS = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' };
const RUN = { threadId: 'thread-1', runId: 'run-1', messages: [], tools: [], context: [], state: {}, forwardedProps: {} };

// The two vectors below are from the AWS Signature Version 4 test suite.
test('signs the AWS get-vanilla test vector', () => {
  const headers = signRequest(
    { url: new URL('https://example.amazonaws.com/'), method: 'GET', headers: {}, body: '' },
    CREDENTIALS,
    { region: 'us-east-1', service: 'service', now: new Date('2015-08-30T12:36:00Z') },
  );
  assert.equal(
    headers.authorization,
    'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
  );
});

test('signs the AWS post-vanilla test vector', () => {
  const headers = signRequest(
    { url: new URL('https://example.amazonaws.com/'), method: 'POST', headers: {}, body: '' },
    CREDENTIALS,
    { region: 'us-east-1', service: 'service', now: new Date('2015-08-30T12:36:00Z') },
  );
  assert.match(headers.authorization, /Signature=5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b$/);
});

test('signs the session token of temporary credentials', () => {
  const headers = signRequest(
    { url: new URL('https://example.amazonaws.com/'), method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
    { ...CREDENTIALS, sessionToken: 'token' },
    { region: 'us-east-1', service: 'service', now: new Date('2015-08-30T12:36:00Z') },
  );
  assert.equal(headers['x-amz-security-token'], 'token');
  assert.match(headers.authorization, /SignedHeaders=content-type;host;x-amz-date;x-amz-security-token,/);
});

test('builds the invocation URL with the ARN encoded as one path segment', () => {
  const url = invocationUrl({ runtimeArn: ARN, region: 'us-east-2' });
  assert.equal(url.host, 'bedrock-agentcore.us-east-2.amazonaws.com');
  assert.equal(url.pathname, `/runtimes/${encodeURIComponent(ARN)}/invocations`);
  assert.equal(url.searchParams.get('qualifier'), 'DEFAULT');
});

test('derives a stable runtime session id of at least 33 characters', () => {
  assert.equal(runtimeSessionId('alice', 't'), runtimeSessionId('alice', 't'));
  assert.notEqual(runtimeSessionId('alice', 't'), runtimeSessionId('alice', 'u'));
  assert.notEqual(runtimeSessionId('alice', 't'), runtimeSessionId('bob', 't'));
  assert.ok(runtimeSessionId('alice', 't').length >= 33);
});

test('credentialsFromEnv fails without a key pair', async () => {
  await assert.rejects(credentialsFromEnv({})(), /AWS_ACCESS_KEY_ID/);
  assert.deepEqual(await credentialsFromEnv({ AWS_ACCESS_KEY_ID: 'a', AWS_SECRET_ACCESS_KEY: 'b', AWS_SESSION_TOKEN: '' })(), {
    accessKeyId: 'a',
    secretAccessKey: 'b',
    sessionToken: undefined,
  });
});

test('requires a runtime, a region and at least one origin', () => {
  assert.throws(() => createAgentCoreProxy({ region: 'us-east-2', allowedOrigins: [ORIGIN] }), /runtimeArn/);
  assert.throws(() => createAgentCoreProxy({ runtimeArn: ARN, region: 'us-east-2', allowedOrigins: [] }), /allowedOrigins/);
});

/** Starts the proxy on a free port with a scripted upstream `fetch`. */
async function start(upstreamFetch, overrides = {}) {
  const calls = [];
  const proxy = createAgentCoreProxy({
    runtimeArn: ARN,
    region: 'us-east-2',
    allowedOrigins: [ORIGIN],
    authorizeThread: async () => 'alice',
    credentials: async () => CREDENTIALS,
    now: () => new Date('2026-01-02T03:04:05Z'),
    fetch: async (url, init) => {
      calls.push({ url, init });
      return upstreamFetch(url, init);
    },
    ...overrides,
  });
  const server = createServer(proxy);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/agent`;
  return { base, calls, close: () => new Promise((resolve) => server.close(resolve)) };
}

const post = (base, body, headers = { origin: ORIGIN }) =>
  fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

const sse = (text) => new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });

test('requires authorization before reading credentials or forwarding a thread', async () => {
  assert.throws(() => createAgentCoreProxy({ runtimeArn: ARN, region: 'us-east-2', allowedOrigins: [ORIGIN] }), /authorizeThread/);
  let credentialsRead = false;
  const proxy = await start(() => sse(''), {
    authorizeThread: async (req, thread) => {
      if (thread !== RUN.threadId) throw new Error('auth offline');
      return null;
    },
    credentials: async () => {
      credentialsRead = true;
      return CREDENTIALS;
    },
  });
  try {
    assert.equal((await post(proxy.base, RUN)).status, 403);
    assert.equal((await post(proxy.base, { ...RUN, threadId: 'other' })).status, 503);
    assert.equal(credentialsRead, false);
    assert.equal(proxy.calls.length, 0);
  } finally {
    await proxy.close();
  }
});

test('forwards a signed run and returns the event stream', async () => {
  const proxy = await start(() => sse('data: {"type":"RUN_STARTED"}\n\n'));
  try {
    const response = await post(proxy.base, RUN);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(await response.text(), 'data: {"type":"RUN_STARTED"}\n\n');

    const [{ url, init }] = proxy.calls;
    assert.equal(String(url), String(invocationUrl({ runtimeArn: ARN, region: 'us-east-2' })));
    assert.equal(init.redirect, 'error');
    assert.equal(init.body, JSON.stringify(RUN));
    assert.equal(init.headers['x-amzn-bedrock-agentcore-runtime-session-id'], runtimeSessionId('alice', 'thread-1'));
    assert.match(init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20260102\/us-east-2\/bedrock-agentcore\/aws4_request, /);
    assert.match(init.headers.authorization, /SignedHeaders=accept;content-type;host;x-amz-date;x-amzn-bedrock-agentcore-runtime-session-id,/);
  } finally {
    await proxy.close();
  }
});

test('does not forward browser headers upstream', async () => {
  const proxy = await start(() => sse(''));
  try {
    await (await post(proxy.base, RUN, { origin: ORIGIN, cookie: 'session=1', authorization: 'Bearer browser' })).text();
    const { headers } = proxy.calls[0].init;
    assert.equal(headers.cookie, undefined);
    assert.match(headers.authorization, /^AWS4-HMAC-SHA256 /);
  } finally {
    await proxy.close();
  }
});

test('refuses a missing or unlisted origin before calling upstream', async () => {
  const proxy = await start(() => sse(''));
  try {
    assert.equal((await post(proxy.base, RUN, {})).status, 403);
    assert.equal((await post(proxy.base, RUN, { origin: 'https://other.example.com' })).status, 403);
    assert.equal(proxy.calls.length, 0);
  } finally {
    await proxy.close();
  }
});

test('accepts only POST', async () => {
  const proxy = await start(() => sse(''));
  try {
    const response = await fetch(proxy.base, { headers: { origin: ORIGIN } });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
  } finally {
    await proxy.close();
  }
});

test('rejects a body over the cap, invalid JSON and a missing thread id', async () => {
  const proxy = await start(() => sse(''), { maxBodyBytes: 64 });
  try {
    assert.equal((await post(proxy.base, { ...RUN, padding: 'x'.repeat(200) })).status, 413);
    assert.equal((await post(proxy.base, '{not json')).status, 400);
    assert.equal((await post(proxy.base, { runId: 'r' })).status, 400);
    assert.equal(proxy.calls.length, 0);
  } finally {
    await proxy.close();
  }
});

test('hides the upstream error body and keeps a throttle visible', async () => {
  const denied = await start(() => new Response('{"message":"User arn:aws:sts::111122223333:assumed-role/x is not authorized"}', { status: 403 }));
  try {
    const response = await post(denied.base, RUN);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'upstream_rejected', status: 403 });
  } finally {
    await denied.close();
  }
  const throttled = await start(() => new Response('slow down', { status: 429 }));
  try {
    assert.equal((await post(throttled.base, RUN)).status, 429);
  } finally {
    await throttled.close();
  }
});

test('answers 502 without detail when upstream or credentials fail', async () => {
  const proxy = await start(() => {
    throw new Error('getaddrinfo ENOTFOUND');
  });
  try {
    const response = await post(proxy.base, RUN);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'upstream_unreachable' });
  } finally {
    await proxy.close();
  }
});

test('streams each chunk as it arrives', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const proxy = await start(
    () =>
      new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(new TextEncoder().encode('data: first\n\n'));
            await gate;
            controller.enqueue(new TextEncoder().encode('data: second\n\n'));
            controller.close();
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  try {
    const response = await post(proxy.base, RUN);
    const reader = response.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.equal(first, 'data: first\n\n', 'the first event arrives before the upstream stream ends');
    release();
    let rest = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += new TextDecoder().decode(part.value);
    assert.equal(rest, 'data: second\n\n');
  } finally {
    await proxy.close();
  }
});

test('aborts the upstream request when the browser disconnects', async () => {
  let upstreamSignal;
  const aborted = new Promise((resolve) => {
    globalThis.__resolveAborted = resolve;
  });
  const proxy = await start((_url, init) => {
    upstreamSignal = init.signal;
    init.signal.addEventListener('abort', () => globalThis.__resolveAborted());
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: first\n\n'));
          init.signal.addEventListener('abort', () => controller.error(new Error('aborted')));
        },
      }),
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    );
  });
  try {
    const controller = new AbortController();
    const response = await fetch(proxy.base, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(RUN),
      signal: controller.signal,
    });
    await response.body.getReader().read();
    controller.abort();
    await aborted;
    assert.equal(upstreamSignal.aborted, true);
  } finally {
    delete globalThis.__resolveAborted;
    await proxy.close();
  }
});

test('releases the upstream stream when the browser disconnects under backpressure', async () => {
  const { connect } = await import('node:net');
  let cancelled;
  const upstreamCancelled = new Promise((resolve) => (cancelled = resolve));
  const megabyte = new Uint8Array(1024 * 1024);
  const proxy = await start(
    () =>
      new Response(
        // An endless stream: the proxy can only stop reading it by cancelling.
        new ReadableStream({ pull: (controller) => controller.enqueue(megabyte), cancel: () => cancelled() }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  try {
    const { port } = new URL(proxy.base);
    const body = JSON.stringify(RUN);
    const socket = connect(Number(port), '127.0.0.1');
    // Never read the response, so the proxy's writes back up, then vanish.
    socket.pause();
    socket.write(
      `POST /agent HTTP/1.1\r\nhost: 127.0.0.1\r\norigin: ${ORIGIN}\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    socket.destroy();
    await upstreamCancelled;
  } finally {
    await proxy.close();
  }
});
