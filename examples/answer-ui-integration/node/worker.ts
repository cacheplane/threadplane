import './offline';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { MemorySaver } from '@langchain/langgraph';
import { Audit } from './audit';
import { events, readRun } from './bridge';
import type { Broker, Turn } from './graph';
import { redemption } from './journeys';

const base = process.env.TP_BROKER;
const token = process.env.TP_TOKEN;
if (!base || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base) || !token) {
  throw new Error('A private loopback broker and token are required.');
}
const authorization = `Bearer ${token}`;
const saver = new MemorySaver();
const audits = new Map<string, Audit>();

function brokerFor({ thread, turn }: Turn, signal: AbortSignal): Broker {
  function post(path: string, data: object) {
    return fetch(base + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ thread, turn, ...data }),
    });
  }
  return {
    async redeem(ref) {
      try {
        const response = await post('/redeem', { ref, branch: 'root' });
        if (response.status === 200) {
          const data = redemption.safeParse(await response.json());
          if (data.success) return data.data;
        }
      } catch {
        signal.throwIfAborted();
      }
      return undefined;
    },
    async observed(digest) {
      const response = await post('/observed', { digest }).catch(
        () => undefined
      );
      signal.throwIfAborted();
      if (response && response.status !== 204)
        throw new Error('Probe observer rejected call.');
    },
  };
}

const server = createServer(async (request, response) => {
  const auth = Buffer.from(request.headers.authorization ?? '');
  const expected = Buffer.from(authorization);
  if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    response.writeHead(401).end();
    return;
  }
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  let audit: Audit | undefined;
  try {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const route = /^\/_audit\/([^/]+)$/.exec(url.pathname);
    if (route && request.method === 'GET') {
      const key = url.searchParams.get('digest');
      if (!key || !/^[a-f0-9]{64}$/.test(key))
        throw new Error('Invalid digest.');
      const thread = route[1];
      const report = await (audits.get(thread) ?? new Audit()).report(
        saver,
        thread,
        key
      );
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(report));
      return;
    }
    if (request.method !== 'POST') throw new Error('Expected a send.');
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of request) {
      length += chunk.length;
      if (length > 65536) throw new Error('Request too large.');
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const run = readRun(url.pathname, body);
    audit = audits.get(run.thread) ?? new Audit();
    audits.set(run.thread, audit);
    audit.inspect('worker request', body);
    const broker = brokerFor(run, controller.signal);
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
    });
    for await (const frame of events(
      run,
      saver,
      broker,
      audit,
      controller.signal
    )) {
      audit.inspect('SSE', frame);
      response.write(frame);
    }
    response.end();
  } catch (error) {
    audit?.inspect('errors', String(error));
    if (response.headersSent) response.destroy();
    else response.writeHead(400).end();
  }
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Failed to bind probe.');
  console.log(JSON.stringify({ url: `http://127.0.0.1:${address.port}` }));
});
