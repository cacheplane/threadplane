import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createEndpoint } from '../server/endpoint';
import { readLive, type LiveEvent } from './live';

const generate = vi.fn();
const review = vi.fn();
const server = createServer(createEndpoint(generate, review));
let url: string;
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No port');
  url = 'http://127.0.0.1:' + address.port;
});
afterAll(() => server.close());
function request(prompt: string, origin = url, signal?: AbortSignal) {
  return fetch(url, {
    method: 'POST',
    body: JSON.stringify({ prompt }),
    signal,
    headers: { 'Content-Type': 'application/json', Origin: origin },
  });
}
test('rejects cross-origin, empty and oversize requests before model access', async () => {
  expect((await request('sample', 'https://example.com')).status).toBe(403);
  expect((await request('  ')).status).toBe(400);
  expect((await request('x'.repeat(5000))).status).toBe(413);
  expect(generate).not.toHaveBeenCalled();
});
test('streams the first revision over HTTP and cancels upstream when the reader leaves', async () => {
  let aborted = false;
  generate.mockImplementationOnce(async (_: string, signal: AbortSignal) =>
    (async function* () {
      yield {
        type: 'response.output_text.delta',
        delta: '<stack>\n<text value="ready" />\n',
      };
      await new Promise<void>((done) =>
        signal.addEventListener('abort', () => {
          aborted = true;
          done();
        })
      );
    })()
  );
  const cancel = new AbortController();
  const response = await request('live', url, cancel.signal);
  expect(response.headers.get('content-type')).toContain(
    'application/x-ndjson'
  );
  const reader = response.body?.getReader();
  expect(reader).toBeDefined();
  let body = '';
  while (!body.includes('"program"')) {
    const part = await reader?.read();
    if (!part || part.done) throw Error('Disconnected');
    body += new TextDecoder().decode(part.value);
  }
  expect((await request('second request')).status).toBe(429);
  cancel.abort();
  await vi.waitFor(() => expect(aborted).toBe(true));
});
test('redacts unexpected provider errors', async () => {
  generate.mockRejectedValueOnce(Error('secret provider detail'));
  const res = await request('sample');
  if (!res.body) throw Error('Empty');
  const received: LiveEvent[] = [];
  await readLive(res.body, (e) => received.push(e));
  expect(received).toEqual([
    { type: 'error', message: 'Could not stream a response from OpenAI.' },
  ]);
});
test('accepts a bounded repair only on the JSX repair route and returns compiler feedback', async () => {
  const repair = {
    prompt: 'Show my total',
    hooks: true,
    jsx: true,
    source: 'function Answer(){}',
    diagnostic: 'Missing return',
  };
  const send = (body: unknown, path = '/repair') =>
    fetch(url + path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { Origin: url, 'Content-Type': 'application/json' },
    });
  expect((await send(repair, '')).status).toBe(400);
  expect((await send({ ...repair, jsx: false })).status).toBe(400);
  expect((await send({ ...repair, source: 'x'.repeat(16385) })).status).toBe(
    400
  );
  const before = generate.mock.calls.length;
  generate.mockResolvedValueOnce(
    (async function* () {
      yield {
        type: 'response.output_text.delta',
        delta:
          'function Answer(){return <stack>\n<button onPress={()=>1}/>\n</stack>}',
      };
      yield { type: 'response.completed' };
    })()
  );
  const response = await send(repair);
  if (!response.body) throw Error('Expected body');
  const events: LiveEvent[] = [];
  await readLive(response.body, (e) => events.push(e));
  expect(events.at(-1)).toMatchObject({
    type: 'error',
    message: expect.stringMatching(/visible.*line 2/),
  });
  expect(generate.mock.calls.length).toBe(before + 1);
  for (const value of [repair.prompt, repair.source, repair.diagnostic])
    expect(generate.mock.calls.at(-1)?.[0]).toContain(value);
});
test('review is opt-in, bounds visible observations and rejects unsupported citations', async () => {
  const data = {
    prompt: 'What is three times four?',
    samples: [{ controls: ['n = 4'], lines: ['11'] }],
  };
  const send = (body: unknown, origin = url) =>
    fetch(url + '/review', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { Origin: origin, 'Content-Type': 'application/json' },
    });
  expect((await send({ ...data, source: 'secret' })).status).toBe(400);
  expect((await send(data, 'https://example.com')).status).toBe(403);
  expect(review).not.toHaveBeenCalled();
  const before = generate.mock.calls.length;
  const result = {
    verdict: 'issue',
    sample: 0,
    quote: '11',
    reason: '3 times 4 is 12.',
  };
  review
    .mockResolvedValueOnce({ ...result, quote: 'secret' })
    .mockResolvedValueOnce(result);
  const bad = await send(data);
  expect(bad.status).toBe(502);
  expect(await bad.text()).not.toContain('secret');
  expect(await (await send(data)).json()).toEqual(result);
  expect(generate.mock.calls.length).toBe(before);
});
