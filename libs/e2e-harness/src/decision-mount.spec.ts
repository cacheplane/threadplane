import { describe, it, expect, afterEach } from 'vitest';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startAimock, type AimockHandle } from './aimock-runner';
import { loadDecisionFixtures, type DecisionFixture } from './decision-mount';

const request = {
  model: 'jev-1',
  state: { messages: [{ role: 'user', content: 'refund my order' }], meta: { locale: 'en', tier: 2 } },
  questions: {
    route: { type: 'choice', instructions: 'Which team handles this?', criteria: ['billing', 'support'] },
    urgency: { type: 'score', instructions: 'How urgent is this?' },
  },
};

const fixture: DecisionFixture = {
  match: { questionIds: ['route', 'urgency'], state: request.state },
  response: {
    status: 200,
    requestId: 'req_1',
    body: {
      model: 'jev-1',
      answers: {
        route: { type: 'choice', choice: 'billing', probabilities: { billing: 0.9, support: 0.1 }, confidence: 0.9 },
        urgency: { type: 'score', score: 3, probabilities: { '3': 0.8 }, confidence: 0.8 },
      },
      usage: { input_tokens: 12, output_tokens: 3 },
    },
  },
};

function writeDecisions(dir: string, file: string, decisions: unknown[]): void {
  mkdirSync(join(dir, 'decisions'), { recursive: true });
  writeFileSync(join(dir, 'decisions', file), JSON.stringify({ decisions }));
}

function post(handle: AimockHandle, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${handle.url}/v1/systemone`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

interface Upstream {
  readonly url: string;
  readonly received: Array<{ headers: IncomingHttpHeaders; body: string; url: string | undefined }>;
  close(): Promise<void>;
}

interface UpstreamReply {
  status: number;
  body: string;
  requestId?: string;
}

async function startUpstream(replyFor: UpstreamReply | ((call: number) => UpstreamReply)): Promise<Upstream> {
  const received: Upstream['received'] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks).toString('utf-8'), url: req.url });
      const reply = typeof replyFor === 'function' ? replyFor(received.length) : replyFor;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (reply.requestId) headers['x-typesafe-request-id'] = reply.requestId;
      res.writeHead(reply.status, headers);
      res.end(reply.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    received,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('decision mount', () => {
  let handle: AimockHandle | null = null;
  let upstream: Upstream | null = null;
  let workDir = '';

  afterEach(async () => {
    if (handle) await handle.stop();
    handle = null;
    if (upstream) await upstream.close();
    upstream = null;
    if (workDir) rmSync(workDir, { recursive: true, force: true });
    workDir = '';
  });

  const makeWorkDir = (): string => {
    workDir = mkdtempSync(join(tmpdir(), 'aimock-decisions-'));
    return workDir;
  };

  describe('replay', () => {
    it('exposes the server root as url', async () => {
      handle = await startAimock({ mode: 'replay', fixturePath: makeWorkDir() });
      expect(handle.url).toMatch(/^http:\/\/[^/]+:\d+$/);
      expect(handle.baseUrl).toBe(`${handle.url}/v1`);
    });

    it('replays a matching decision', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'systemone.json', [fixture]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });

      const res = await post(handle, request);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-typesafe-request-id')).toBe('req_1');
      expect(await res.json()).toEqual(fixture.response.body);
    });

    it('replays from a folder that holds only decisions/', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'systemone.json', [fixture]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });
      expect((await post(handle, request)).status).toBe(200);
    });

    it('matches regardless of question key order and state key order', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'systemone.json', [fixture]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });

      const reordered = {
        questions: { urgency: request.questions.urgency, route: request.questions.route },
        state: { meta: { tier: 2, locale: 'en' }, messages: [{ content: 'refund my order', role: 'user' }] },
        model: 'jev-1',
      };
      const res = await post(handle, reordered);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(fixture.response.body);
    });

    it('treats array order in state as significant', async () => {
      const dir = makeWorkDir();
      const state = { turns: [{ a: 1 }, { b: 2 }] };
      writeDecisions(dir, 'systemone.json', [
        { match: { questionIds: ['route'], state }, response: { status: 200, body: { answers: {} } } },
      ]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });

      const questions = { route: request.questions.route };
      expect((await post(handle, { model: 'm', state, questions })).status).toBe(200);
      const swapped = await post(handle, { model: 'm', state: { turns: [{ b: 2 }, { a: 1 }] }, questions });
      expect(swapped.status).toBe(404);
    });

    it('uses the first matching fixture across files in name order', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'a.json', [{ ...fixture, response: { ...fixture.response, requestId: 'req_a' } }]);
      writeDecisions(dir, 'b.json', [{ ...fixture, response: { ...fixture.response, requestId: 'req_b' } }]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });
      expect((await post(handle, request)).headers.get('x-typesafe-request-id')).toBe('req_a');
    });

    it('answers 404 naming the question ids on a miss, without echoing state', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'systemone.json', [fixture]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });

      const res = await post(handle, { ...request, state: { secret: 'conversation text here' } });
      expect(res.status).toBe(404);
      const text = await res.text();
      const body = JSON.parse(text) as { error: { message: string; type: string } };
      expect(body.error.type).toBe('decision_fixture_miss');
      expect(body.error.message).toContain('route');
      expect(body.error.message).toContain('urgency');
      expect(text).not.toContain('conversation text here');
    });

    it('reports each request to onDecisionRequest with its sorted question ids and whether it matched', async () => {
      const dir = makeWorkDir();
      writeDecisions(dir, 'systemone.json', [fixture]);
      const seen: unknown[] = [];
      handle = await startAimock({
        mode: 'replay',
        fixturePath: dir,
        onDecisionRequest: (info) => seen.push(info),
      });

      await post(handle, { ...request, questions: { urgency: request.questions.urgency, route: request.questions.route } });
      await post(handle, { ...request, state: { secret: 'conversation text here' } });
      await post(handle, 'not json');
      expect(seen).toEqual([
        { questionIds: ['route', 'urgency'], matched: true },
        { questionIds: ['route', 'urgency'], matched: false },
      ]);
      // Never the state or headers.
      expect(JSON.stringify(seen)).not.toContain('conversation text here');
    });

    it('answers the 404 miss when the folder has no decisions/', async () => {
      const dir = makeWorkDir();
      writeFileSync(
        join(dir, 'chat.json'),
        JSON.stringify({ fixtures: [{ match: { userMessage: 'hi' }, response: { content: 'Hi!' } }] }),
      );
      handle = await startAimock({ mode: 'replay', fixturePath: dir });
      const res = await post(handle, request);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: { type: string } }).error.type).toBe('decision_fixture_miss');
    });

    it('answers the 404 miss when the fixture path is a single file', async () => {
      const dir = makeWorkDir();
      const file = join(dir, 'chat.json');
      writeFileSync(file, JSON.stringify({ fixtures: [] }));
      handle = await startAimock({ mode: 'replay', fixturePath: file });
      expect((await post(handle, request)).status).toBe(404);
    });

    it('leaves chat fixtures working when a decisions folder is present', async () => {
      const dir = makeWorkDir();
      writeFileSync(
        join(dir, 'chat.json'),
        JSON.stringify({ fixtures: [{ match: { userMessage: 'say hi' }, response: { content: 'Hi!' } }] }),
      );
      writeDecisions(dir, 'systemone.json', [fixture]);
      handle = await startAimock({ mode: 'replay', fixturePath: dir });

      const chat = await fetch(`${handle.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'fixture-model', messages: [{ role: 'user', content: 'say hi' }] }),
      });
      expect(chat.status).toBe(200);
      const body = (await chat.json()) as { choices: Array<{ message: { content: string } }> };
      expect(body.choices[0]?.message.content).toBe('Hi!');
      expect((await post(handle, request)).status).toBe(200);
    });

    it('answers 400 on malformed JSON or a body without questions', async () => {
      handle = await startAimock({ mode: 'replay', fixturePath: makeWorkDir() });
      for (const body of ['{not json', JSON.stringify({ model: 'm', state: {} }), JSON.stringify({ questions: [] })]) {
        const res = await post(handle, body);
        expect(res.status).toBe(400);
        expect(((await res.json()) as { error: { type: string } }).error.type).toBe('decision_fixture_bad_request');
      }
    });

    it('answers 405 to a non-POST method', async () => {
      handle = await startAimock({ mode: 'replay', fixturePath: makeWorkDir() });
      const res = await fetch(`${handle.url}/v1/systemone`);
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('POST');
      const body = (await res.json()) as { error: { message: unknown; type: unknown } };
      expect(Object.keys(body)).toEqual(['error']);
      expect(typeof body.error.message).toBe('string');
      expect(body.error.type).toBe('decision_method_not_allowed');
    });
  });

  describe('loadDecisionFixtures', () => {
    it('reads every json file in the folder in name order', () => {
      const dir = makeWorkDir();
      writeFileSync(join(dir, 'b.json'), JSON.stringify({ decisions: [{ ...fixture, response: { status: 200, body: 'b' } }] }));
      writeFileSync(join(dir, 'a.json'), JSON.stringify({ decisions: [{ ...fixture, response: { status: 200, body: 'a' } }] }));
      writeFileSync(join(dir, 'notes.md'), '# not a fixture');
      expect(loadDecisionFixtures(dir).map((f) => f.response.body)).toEqual(['a', 'b']);
    });

    it('names the file when it is not valid JSON', () => {
      const dir = makeWorkDir();
      writeFileSync(join(dir, 'garbled.json'), '{not json');
      expect(() => loadDecisionFixtures(dir)).toThrow(join(dir, 'garbled.json'));
    });

    const validEntry = { match: { questionIds: ['route'], state: { note: 'private-state-text' } }, response: { status: 200, body: {} } };
    const invalidEntries: Array<[string, unknown]> = [
      ['entry is not an object', 'nope'],
      ['match is not an object', { ...validEntry, match: 'route' }],
      ['questionIds is missing', { ...validEntry, match: { state: validEntry.match.state } }],
      ['questionIds holds a non-string', { ...validEntry, match: { ...validEntry.match, questionIds: ['route', 7] } }],
      ['response is not an object', { ...validEntry, response: null }],
      ['status is not a number', { ...validEntry, response: { status: '200', body: {} } }],
      ['requestId is not a string', { ...validEntry, response: { status: 200, requestId: 1, body: {} } }],
    ];
    for (const [label, entry] of invalidEntries) {
      it(`rejects an entry at load time when ${label}, naming the file and index`, () => {
        const dir = makeWorkDir();
        const file = join(dir, 'bad.json');
        writeFileSync(file, JSON.stringify({ decisions: [validEntry, entry] }));
        let message = '';
        try {
          loadDecisionFixtures(dir);
        } catch (err) {
          message = (err as Error).message;
        }
        expect(message).toContain(file);
        expect(message).toContain('entry 1');
        expect(message).not.toContain('private-state-text');
      });
    }

    it('accepts any JSON as state and body', () => {
      const dir = makeWorkDir();
      writeFileSync(
        join(dir, 'ok.json'),
        JSON.stringify({ decisions: [{ match: { questionIds: [], state: null }, response: { status: 200, body: 'text' } }] }),
      );
      expect(loadDecisionFixtures(dir)).toHaveLength(1);
    });

    it('names the file when it has no decisions array', () => {
      const dir = makeWorkDir();
      writeFileSync(join(dir, 'broken.json'), JSON.stringify({ fixtures: [] }));
      expect(() => loadDecisionFixtures(dir)).toThrow('broken.json');
    });
  });

  describe('record', () => {
    const token = 'made-up-token-7f3a';
    const upstreamBody = JSON.stringify(fixture.response.body);

    const recordFile = (dir: string): string => join(dir, 'decisions', 'recorded.json');

    it('records through to the upstream and stores no Authorization header', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream({ status: 200, body: upstreamBody, requestId: 'req_up' });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      const res = await post(handle, request, { authorization: `Bearer ${token}` });
      expect(res.status).toBe(200);
      expect(res.headers.get('x-typesafe-request-id')).toBe('req_up');
      expect(await res.json()).toEqual(fixture.response.body);

      expect(upstream.received).toHaveLength(1);
      expect(upstream.received[0]?.url).toBe('/v1/systemone');
      expect(upstream.received[0]?.headers.authorization).toBe(`Bearer ${token}`);
      expect(JSON.parse(upstream.received[0]?.body ?? '')).toEqual(request);

      const raw = readFileSync(recordFile(dir), 'utf-8');
      expect(raw.toLowerCase()).not.toContain('authorization');
      expect(raw).not.toContain(token);
      expect(raw.endsWith('}\n')).toBe(true);
      expect(raw).toBe(
        `${JSON.stringify(
          {
            decisions: [
              {
                match: { questionIds: ['route', 'urgency'], state: request.state },
                response: { status: 200, requestId: 'req_up', body: fixture.response.body },
              },
            ],
          },
          null,
          2,
        )}\n`,
      );
    });

    it('replaces an earlier recording of the same match in place', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream((call) => ({
        status: 200,
        body: JSON.stringify({ answers: { call } }),
        requestId: `req_${call}`,
      }));
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      await post(handle, request, { authorization: `Bearer ${token}` }); // call 1: match A
      await post(handle, { ...request, state: { other: true } }); // call 2: match B
      // call 3: match A again, keys in another order
      await post(handle, {
        questions: { urgency: {}, route: {} },
        state: { meta: { tier: 2, locale: 'en' }, messages: request.state.messages },
      });
      expect(upstream.received).toHaveLength(3);

      const recorded = loadDecisionFixtures(join(dir, 'decisions'));
      expect(recorded).toHaveLength(2);
      expect(recorded[0]?.match.state).toEqual(request.state);
      expect(recorded[0]?.response).toEqual({ status: 200, requestId: 'req_3', body: { answers: { call: 3 } } });
      expect(recorded[1]?.match.state).toEqual({ other: true });
      expect(recorded[1]?.response).toEqual({ status: 200, requestId: 'req_2', body: { answers: { call: 2 } } });
    });

    it('keeps the stored entries a later replay can read', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream({ status: 200, body: upstreamBody, requestId: 'req_up' });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });
      await post(handle, request, { authorization: `Bearer ${token}` });
      await handle.stop();

      handle = await startAimock({ mode: 'replay', fixturePath: dir });
      const res = await post(handle, request);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-typesafe-request-id')).toBe('req_up');
    });

    it('passes a non-2xx upstream answer through without storing it', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream({ status: 401, body: JSON.stringify({ error: 'unauthorized' }) });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      const res = await post(handle, request, { authorization: `Bearer ${token}` });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized' });
      expect(existsSync(recordFile(dir))).toBe(false);
    });

    it('passes an unparseable upstream answer through without storing it', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream({ status: 200, body: 'not json' });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      const res = await post(handle, request, { authorization: `Bearer ${token}` });
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('not json');
      expect(existsSync(recordFile(dir))).toBe(false);
    });

    it('answers 400 and forwards nothing for an unkeyable request', async () => {
      const dir = makeWorkDir();
      upstream = await startUpstream({ status: 200, body: upstreamBody });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      for (const body of ['{not json', JSON.stringify({ model: 'm', state: {} })]) {
        const res = await post(handle, body, { authorization: `Bearer ${token}` });
        expect(res.status).toBe(400);
        expect(((await res.json()) as { error: { type: string } }).error.type).toBe('decision_fixture_bad_request');
      }
      expect(upstream.received).toHaveLength(0);
      expect(existsSync(recordFile(dir))).toBe(false);
    });

    it('answers 500 naming the record file when it cannot be read', async () => {
      const dir = makeWorkDir();
      mkdirSync(join(dir, 'decisions'));
      writeFileSync(recordFile(dir), '{not json');
      upstream = await startUpstream({ status: 200, body: upstreamBody, requestId: 'req_up' });
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: upstream.url });

      const res = await post(handle, request, { authorization: `Bearer ${token}` });
      expect(res.status).toBe(500);
      const text = await res.text();
      const body = JSON.parse(text) as { error: { message: string; type: string } };
      expect(body.error.type).toBe('decision_record_error');
      expect(body.error.message).toContain(recordFile(dir));
      expect(text).not.toContain(token);
      expect(text).not.toContain('refund my order');
      expect(readFileSync(recordFile(dir), 'utf-8')).toBe('{not json');
    });

    it('answers 502 without the token when the upstream is down', async () => {
      const dir = makeWorkDir();
      const down = await startUpstream({ status: 200, body: '{}' });
      const downUrl = down.url;
      await down.close();
      handle = await startAimock({ mode: 'record', recordDir: dir, decisionUpstream: downUrl });

      const res = await post(handle, request, { authorization: `Bearer ${token}` });
      expect(res.status).toBe(502);
      const text = await res.text();
      expect((JSON.parse(text) as { error: { type: string } }).error.type).toBe('decision_upstream_error');
      expect(text).not.toContain(token);
      expect(existsSync(recordFile(dir))).toBe(false);
    });
  });
});
