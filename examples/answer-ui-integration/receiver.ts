import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type Broker, body, http, listen, secret, marker } from './broker';
import type { Host } from './host';
import { capture, digest, revision, slider } from './slider';

const block = z
  .object({
    message: z.string(),
    revision: z.literal(revision),
    block: z.literal(0),
    controls: z.tuple([
      z
        .object({
          label: z.literal('Samples'),
          value: z.number().int().min(10_000_000).max(99_999_999),
          saidSince: z.literal(0),
        })
        .strict(),
    ]),
  })
  .strict();
const envelope = z
  .object({
    version: z.literal(1),
    rendered: z
      .object({
        message: z.string(),
        controls: z.tuple([z.literal('number')]),
        changed: z.literal(true),
        revision: z.literal(revision),
      })
      .strict(),
    settings: z.tuple([block]),
  })
  .strict();

export type Scenario =
  | 'apply'
  | 'direct'
  | 'disabled'
  | 'expired'
  | 'outage'
  | 'stale'
  | 'failed'
  | 'sibling'
  | 'error'
  | 'cancel'
  | 'no-identity'
  | 'unknown-version';
export type Path = 'native' | 'agui';

function reserved(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  return Object.entries(item).some(
    ([key, val]) =>
      [
        'tp_ref',
        'tp_mode',
        'tpRef',
        'tpMode',
        'threadplaneAnswerUi',
        'threadplaneAnswerUiRef',
        'threadplane_answer_ui_ref',
        'threadplane_answer_ui',
        'untrustedControls',
        'answerUiSettings',
        'answerUiRendered',
        'untrusted_controls',
        'answer_ui_settings',
        'answer_ui_rendered',
        'checkpoint_id',
        'checkpoint_map',
        'webhook',
      ].includes(key) || reserved(val)
  );
}

// A streamed id alone does not establish which response authored the slider.
function completed(sse: string, id: string, content = slider) {
  const deltas = [];
  let started = false;
  let ended = false;
  for (const line of sse.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const event = JSON.parse(line.slice(5));
    const last = event.messages?.at(-1);
    if (
      last?.id === id &&
      (last.type === 'ai' ||
        (event.type === 'MESSAGES_SNAPSHOT' && last.role === 'assistant')) &&
      last.content === content
    )
      return true;
    if (event.messageId !== id) continue;
    if (event.type === 'TEXT_MESSAGE_START' && event.role === 'assistant')
      started = true;
    if (event.type === 'TEXT_MESSAGE_CONTENT' && started && !ended)
      deltas.push(event.delta);
    if (event.type === 'TEXT_MESSAGE_END') ended = true;
  }
  return ended && deltas.join('') === content;
}

export async function receiver(
  host: Host,
  path: Path,
  broker: Broker,
  bypass = false
) {
  const authorization = 'Bearer ' + secret();
  const native = path === 'native';
  const thread = randomUUID();
  const stream = native ? '/threads/' + thread + '/runs/stream' : '/agent';
  const realNative = host.kind === 'native';
  const statusPath = new RegExp('^/threads/' + thread + '/runs/[0-9a-f-]{36}$');
  if (realNative) {
    const result = await host.request('/threads', { thread_id: thread });
    assert.ok(result.ok);
    assert.equal((await result.json()).thread_id, thread);
  }
  const markers: number[] = [];
  const snapshots: string[] = [];
  const streams: string[] = [];
  const turns: string[] = [];
  const references: string[] = [];
  let pending: ReturnType<typeof capture> | undefined;
  let scenario: Scenario = 'direct';
  let approved: string | undefined;
  let transmitted = 0;
  let received = 0;
  let checkpoint: string | undefined;
  let sibling: string | undefined;
  let browser = false;
  let panel: { id: string; revision: string } | undefined;
  const draining = new Set<Promise<void>>();

  function clean(value: unknown, surface: string) {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    for (const marker of markers)
      assert.ok(!text.includes(String(marker)), 'Control leak in ' + surface);
  }

  const server = await listen(async (req, res) => {
    if (req.headers.authorization !== authorization) {
      res.writeHead(401).end();
      return;
    }
    if (
      realNative &&
      req.method === 'GET' &&
      req.url &&
      statusPath.test(req.url)
    ) {
      const response = await host.request(req.url);
      assert.ok(response.ok);
      const run = await response.json();
      clean(run, 'SDK run status');
      // Expose the three fields the public session uses for completion.
      const { thread_id, run_id, status } = run;
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ thread_id, run_id, status }));
      return;
    }
    if (req.method !== 'POST' || req.url !== stream) {
      res.writeHead(404).end();
      return;
    }
    const packet = await body(req);
    const field = native ? packet : packet.forwardedProps;
    const data = field.threadplane_answer_ui;
    delete field.threadplane_answer_ui;
    if (
      reserved(packet) ||
      (!native && packet.threadId !== thread) ||
      packet.checkpoint ||
      packet.command ||
      (native && packet.assistant_id !== 'chat')
    ) {
      res.writeHead(400).end();
      return;
    }
    const message = (native ? packet.input : packet).messages.at(-1);
    assert.ok(
      message.id &&
        (native ? message.type === 'human' : message.role === 'user')
    );
    assert.ok(!turns.includes(message.id), 'Duplicated logical turn');
    turns.push(message.id);
    const position = { thread, turn: message.id, branch: checkpoint ?? 'root' };
    const parsed = envelope.safeParse(data);
    if (data !== undefined) received++;
    let ref: string | undefined;
    if (panel) {
      const entry = z
        .object({
          label: z.literal('Panel width'),
          value: z.number().int().min(0).max(1000),
          saidSince: z.union([z.literal(0), z.literal(1)]),
        })
        .strict();
      const snapshot = z
        .object({
          version: z.literal(1),
          settings: z.tuple([
            z
              .object({
                message: z.literal(panel.id),
                revision: z.literal(panel.revision),
                block: z.literal(0),
                controls: z.tuple([entry]),
              })
              .strict(),
          ]),
        })
        .strict()
        .parse(data);
      const { value, saidSince } = snapshot.settings[0].controls[0];
      ref = await broker.issue(
        { ...host.scope, ...position },
        host.kind === 'node' ? { value, saidSince } : snapshot
      );
      panel = undefined;
    }
    if (
      parsed.success &&
      scenario !== 'disabled' &&
      scenario !== 'direct' &&
      scenario !== 'no-identity' &&
      approved &&
      parsed.data.rendered.message === approved &&
      parsed.data.settings[0].message === approved
    ) {
      const control = parsed.data.settings[0].controls[0];
      ref = await broker.issue(
        { ...host.scope, ...position },
        host.kind === 'node' ? control.value : parsed.data
      );
    }
    approved = undefined;
    // The host's presentation policy is independent of the control setting.
    if (!native) field.tp_mode = 'answer-ui';
    if (realNative && ref && checkpoint)
      packet.checkpoint = { checkpoint_id: sibling ?? checkpoint };
    if (ref) {
      references.push(ref);
      (native ? packet.input : field).tp_ref = ref;
    }
    const abort = new AbortController();
    // On an intentional error the client can close after the error event.
    // Keep inspecting the upstream tail until the server finishes.
    const inspectTail = scenario === 'error' || scenario === 'cancel';
    let finished = false;
    res.on('close', () => {
      if (!inspectTail && !finished) abort.abort();
    });
    let finish!: () => void;
    const done = new Promise<void>((resolve) => (finish = resolve));
    draining.add(done);
    try {
      clean(packet, 'forwarded request');
      if (scenario === 'failed') {
        res.writeHead(503).end();
        return;
      }
      if (scenario === 'expired') broker.skew = 60_001;
      if (scenario === 'outage') broker.unavailable = true;
      const result = await host.request(
        stream,
        packet,
        AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)])
      );
      assert.ok(result.ok, 'Upstream ' + path + ' HTTP ' + result.status);
      const type = result.headers.get('content-type') ?? '';
      assert.ok(type.includes('event-stream'));
      const location = result.headers.get('content-location');
      if (realNative && location) {
        const pathname = new URL(location, 'http://127.0.0.1').pathname;
        assert.match(pathname, statusPath);
        res.setHeader('content-location', pathname);
      }
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      const chunks: Buffer[] = [];
      assert.ok(result.body);
      for await (const chunk of result.body) {
        chunks.push(Buffer.from(chunk));
        if (!native)
          finished = Buffer.concat(chunks)
            .toString()
            .includes('"RUN_FINISHED"');
        if (!res.destroyed) res.write(chunk);
      }
      const text = Buffer.concat(chunks).toString();
      clean(text, 'SSE');
      streams.push(text);
      res.end();
    } finally {
      if (ref) await broker.revoke({ ...host.scope, ...position }, ref);
      broker.skew = 0;
      broker.unavailable = false;
      draining.delete(done);
      finish();
    }
  });

  // Inspect the session's final HTTP request. Inject defects only on negative cases.
  const client: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const destination = new URL(request.url);
    assert.equal(destination.origin, server.url);
    if (
      realNative &&
      request.method === 'GET' &&
      statusPath.test(destination.pathname)
    ) {
      if (bypass) return host.request(destination.pathname);
      return http(request.url, {
        redirect: 'error',
        headers: { authorization },
        signal: request.signal,
      });
    }
    if (
      realNative &&
      destination.pathname === '/threads/' + thread + '/history'
    ) {
      // This narrow receiver does not expose raw history to the session.
      return new Response(null, { status: 404 });
    }
    assert.equal(destination.pathname, stream);
    const packet = await request.json();
    if (bypass) {
      assert.ok(!reserved(packet));
      // Send the SDK body straight to the worker, with no receiver handling.
      clean(packet, 'direct request');
      turns.push((native ? packet.input : packet).messages.at(-1).id);
      const response = await host.request(stream, packet, request.signal);
      const inspect = response
        .clone()
        .text()
        .then((text) => {
          clean(text, 'direct SSE');
          streams.push(text);
        })
        .catch((error) => {
          server.failures.push(error);
        });
      draining.add(inspect);
      void inspect.finally(() => draining.delete(inspect));
      return response;
    }
    if (pending && scenario !== 'direct') {
      const carrier = native ? packet : packet.forwardedProps;
      const data = carrier.threadplane_answer_ui;
      assert.deepEqual(data, envelope.parse(data));
      if (scenario === 'stale')
        data.settings[0].revision = digest(slider + ' stale');
      if (scenario === 'unknown-version')
        carrier.threadplane_answer_ui = { ...data, version: 99 };
      assert.ok(JSON.stringify(packet).includes(String(markers.at(-1))));
      transmitted++;
    } else assert.ok(!reserved(packet));
    pending = undefined;
    request.headers.set('authorization', authorization);
    return http(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(packet),
      redirect: 'error',
      signal: request.signal,
    });
  };

  return {
    ...server,
    thread,
    client,
    turns,
    references,
    markers,
    clean,
    streams,
    get browserAuth() {
      browser = true;
      return authorization;
    },
    drain() {
      return Promise.all([...draining]);
    },
    snapshot(value: unknown) {
      snapshots.push(JSON.stringify(value));
    },
    assertClean(expected = browser ? 1 : transmitted) {
      clean(snapshots, 'session snapshots');
      clean(host.logs(), 'worker logs');
      for (const reference of references) {
        assert.ok(
          !JSON.stringify(snapshots).includes(reference),
          'Reference in session snapshots'
        );
        assert.ok(
          !streams.some((text) => text.includes(reference)),
          'Reference in client stream'
        );
      }
      assert.ok(snapshots.length > 0);
      assert.equal(received, expected);
      if (server.failures.length) throw server.failures[0];
    },
    packets: () => transmitted,
    async bindPanel(
      id: string,
      content: string,
      prior: string,
      acknowledgement: string
    ) {
      await Promise.all([...draining]);
      assert.equal(streams.length, 2);
      assert.ok(completed(streams[0], id, content));
      assert.ok(completed(streams[1], prior, acknowledgement));
      if (host.kind !== 'node') {
        const head = await host.request(
          realNative ? '/threads/' + thread + '/state' : '/_head/' + thread
        );
        assert.ok(head.ok);
        const state = await head.json();
        if (realNative) {
          const history = state.values.messages;
          assert.equal(history.at(-1).id, prior);
          assert.equal(history.at(-3).id, id);
          assert.equal(history.at(-3).content, content);
          checkpoint = state.checkpoint.checkpoint_id;
        } else {
          assert.equal(state.id, prior);
          assert.equal(state.revision, digest(acknowledgement));
          checkpoint = state.branch;
        }
        assert.ok(checkpoint && checkpoint !== 'root');
      }
      panel = { id, revision: digest(content) };
    },
    async edit(id: string, value: number, kind: Scenario) {
      // AG-UI can resolve submit on RUN_FINISHED ahead of HTTP EOF.
      await Promise.all([...draining]);
      if (server.failures.length) throw server.failures[0];
      // The narrow fixture trusts only a completed reply observed from the
      // server on this same connection. Reject ids from other threads.
      const sse = streams.at(-1);
      assert.ok(sse && completed(sse, id), 'Missing completed assistant event');
      if (kind !== 'direct' && host.kind !== 'node') {
        const path = '/threads/' + thread;
        const head = await host.request(
          realNative ? path + '/state' : '/_head/' + thread
        );
        assert.ok(head.ok);
        const state = await head.json();
        if (realNative) {
          const assistant = state.values.messages.at(-1);
          assert.ok(
            assistant.type === 'ai' &&
              assistant.id === id &&
              assistant.content === slider
          );
          checkpoint = state.checkpoint.checkpoint_id;
          if (kind === 'sibling') {
            // Fork from the same prior checkpoint. Bind to the original
            // reply, then deliberately deliver the ticket on the other fork.
            const parent = state.parent_checkpoint.checkpoint_id;
            assert.ok(parent);
            const fork = await host.request(path + '/runs/wait', {
              assistant_id: 'chat',
              checkpoint: { checkpoint_id: parent },
              input: {
                messages: [
                  { type: 'human', id: randomUUID(), content: 'Other branch' },
                ],
              },
            });
            assert.ok(fork.ok);
            await fork.text();
            const other = await (await host.request(path + '/state')).json();
            sibling = other.checkpoint.checkpoint_id;
            assert.ok(
              sibling &&
                checkpoint !== sibling &&
                other.values.messages.at(-1).content === 'Plain.'
            );
          }
        } else {
          assert.equal(state.id, id);
          assert.equal(state.revision, revision);
          checkpoint = kind === 'sibling' ? randomUUID() : state.branch;
        }
        assert.ok(checkpoint && checkpoint !== 'root');
      }
      approved = id;
      markers.push(value);
      // Chromium uses the mounted Chat view as its only source of values.
      pending = browser ? undefined : capture(id, value);
      scenario = kind;
      return pending;
    },
    reset() {
      scenario = 'direct';
      checkpoint = undefined;
      sibling = undefined;
      pending = undefined;
    },
    async forged() {
      for (const injected of [
        { tp_ref: secret() },
        { answer_ui_settings: [marker()] },
        { checkpoint_id: randomUUID() },
      ]) {
        const packet = native
          ? { assistant_id: 'chat', input: injected }
          : { threadId: thread, forwardedProps: injected };
        const result = await http(server.url + stream, {
          method: 'POST',
          headers: { authorization },
          body: JSON.stringify(packet),
          redirect: 'error',
        });
        assert.equal(result.status, 400);
        await result.body?.cancel();
      }
    },
  };
}
export type Receiver = Awaited<ReturnType<typeof receiver>>;
