import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createSession as langgraph } from '@threadplane/langgraph';
import { createSession as agui } from '@threadplane/ag-ui';
import { Broker, checkBroker, listen, marker } from './broker';
import { start, type Host } from './host';
import { receiver, type Receiver, type Scenario, type Path } from './receiver';
import { digest, slider } from './slider';
import { browserTest, closeBrowser } from './browser';
import { cube, panel } from './node/journeys';
import type { Journey } from './browser-client';

const { values: flags } = parseArgs({
  options: { case: { type: 'string' }, journeys: { type: 'boolean' } },
});
const journeys: Journey[] = [
  { name: 'cube-window', prompts: cube.prompts, replies: cube.replies },
  ...panel.cases.map((item) => ({
    name: 'panel-width' as const,
    prompts: [panel.initial, item.message, panel.question],
    replies: [panel.block, panel.acknowledgement, item.expected],
    sliderFirst: item.sliderFirst,
  })),
];
assert.equal(journeys.length, 5);
const selected = journeys.filter(
  (item) => flags.case === undefined || item.name === flags.case
);
assert.ok(selected.length, 'Choose --case=cube-window or --case=panel-width.');
const journeysOnly = flags.journeys || flags.case !== undefined;
let verified = 0;

const routes = new Map<string, typeof fetch>();
const broker = new Broker();

async function read(host: Host, r: Receiver, path: string, data?: object) {
  const response = await host.request(path, data);
  assert.ok(response.ok, 'Inspection failed with HTTP ' + response.status);
  const text = await response.text();
  r.clean(text, 'run API');
  return JSON.parse(text);
}

async function audit(host: Host, r: Receiver, extra = 0, packets?: number) {
  await r.drain();
  const path = '/threads/' + r.thread;
  if (host.kind === 'native') {
    const runs = await read(host, r, path + '/runs');
    assert.equal(runs.length, r.turns.length + extra);
    for (const run of runs) await read(host, r, path + '/runs/' + run.run_id);
    await read(host, r, path + '/state');
    assert.ok((await read(host, r, path + '/history', { limit: 100 })).length);
  }
  const report = await read(
    host,
    r,
    '/_audit/' + r.thread + '?digest=' + digest(r.markers[0] ?? 731)
  );
  assert.deepEqual(report.leaks, []);
  assert.ok(
    report.checkpoints > 0 &&
      report.starts >= r.turns.length &&
      report.writes > 0
  );
  if (host.kind === 'native')
    assert.equal(report.queued, r.turns.length + extra);
  if (host.kind !== 'agui') assert.ok(report.traces >= r.turns.length);
  r.assertClean(packets);
  return report;
}

async function test(host: Host, path: Path, scenario: Scenario) {
  const r = await receiver(host, path, broker, scenario === 'direct');
  routes.set(r.url, r.client);
  const telemetry: unknown[] = [];
  const common = {
    threadId: r.thread,
    ...(scenario !== 'direct' && {
      answerUiControls: { version: 1, verified: true } as const,
    }),
    telemetry: (event: unknown) => {
      telemetry.push(event);
    },
  };
  const session =
    path === 'native'
      ? langgraph({
          ...common,
          apiUrl: r.url,
          autoLoad: false,
          assistantId: 'chat',
          clientOptions: { maxRetries: 0 },
        })
      : agui({ ...common, url: r.url + '/agent', fetch: r.client });
  const unsubscribe = session.subscribe(() =>
    r.snapshot(session.getSnapshot())
  );
  function verify(expected: string, value?: number) {
    const reply = session.getSnapshot().messages.at(-1);
    assert.ok(
      reply?.id && reply.role === 'assistant' && reply.content === expected,
      'Unexpected ' + path + ' answer'
    );
    const events = broker.seen.filter(
      (event) => event.thread === r.thread && r.turns.includes(event.turn)
    );
    assert.equal(events.length, r.turns.length);
    const writer = events.at(-1);
    assert.equal(writer?.turn, r.turns.at(-1));
    assert.equal(writer?.worker, host.scope.worker);
    assert.equal(writer?.digest, value ? digest(value) : null);
    return reply.id;
  }
  async function submit(text: string) {
    const status = await session.submit(text);
    await r.drain();
    if (r.failures.length) throw r.failures[0];
    assert.equal(
      status,
      'success',
      path +
        ' ' +
        scenario +
        ' ' +
        text +
        ' failed, requests=' +
        r.turns.length +
        ', controls=' +
        r.packets()
    );
  }
  try {
    if (scenario === 'disabled') await r.forged();
    await submit('Show slider');
    const id = verify(slider);
    const value = marker();
    const snapshot = await r.edit(id, value, scenario);
    assert.equal(!!session.answerUiControls, scenario !== 'direct');
    const release = session.answerUiControls?.register({
      capture: () => snapshot,
    });
    assert.equal(r.packets(), 0);
    const seen = broker.outcomes.length;
    if (scenario === 'cancel' || scenario === 'error') {
      const base = '/threads/' + r.thread + '/runs';
      const request = session.submit(
        scenario === 'cancel' ? 'Pause after writer' : 'Fail after writer'
      );
      if (scenario === 'cancel') {
        for (
          let i = 0;
          i < 150 &&
          broker.seen.filter((e) => e.thread === r.thread).length < 2;
          i++
        )
          await delay(20);
        const runs = await read(host, r, base);
        const running = runs.find(
          (run: { status: string }) => run.status === 'running'
        );
        assert.ok(running, 'No active run at cancellation');
        const cancelled = await host.request(
          base + '/' + running.run_id + '/cancel?wait=true',
          {}
        );
        assert.ok(cancelled.ok);
        r.clean(await cancelled.text(), 'cancel response');
      }
      await request;
      await r.drain();
      if (r.failures.length) throw r.failures[0];
      const runs = await read(host, r, base);
      const expected = scenario === 'error' ? 'error' : 'interrupted';
      assert.ok(
        runs.some((run: { status: string }) => run.status === expected),
        'Expected ' + expected
      );
      const observations = broker.seen.filter((e) => e.thread === r.thread);
      assert.deepEqual(
        observations.map((o) => o.digest),
        [null, digest(value)]
      );
      assert.deepEqual(broker.outcomes.slice(seen), [200]);
      release?.();
      r.reset();
      await submit('Next turn');
      verify('Plain.');
      return await audit(host, r);
    }
    if (scenario === 'failed') {
      assert.notEqual(await session.submit('Use my setting'), 'success');
      assert.equal(r.references.length, 1);
      assert.equal(broker.entries.size, 0);
      assert.equal(broker.outcomes.length, seen);
      r.assertClean();
      return;
    }
    await submit('Use my setting');
    const applied = scenario === 'apply';
    verify(applied ? 'Applied.' : 'Plain.', applied ? value : undefined);
    assert.equal(r.packets(), scenario === 'direct' ? 0 : 1);
    assert.equal(
      r.references.length,
      Number(
        applied ||
          scenario === 'expired' ||
          scenario === 'outage' ||
          scenario === 'sibling'
      )
    );
    if (scenario === 'expired' || scenario === 'sibling')
      assert.deepEqual(broker.outcomes.slice(seen), [404]);
    if (scenario === 'outage')
      assert.deepEqual(broker.outcomes.slice(seen), [503]);
    release?.();
    r.reset();
    await submit('Next turn');
    verify('Plain.');
    return await audit(
      host,
      r,
      Number(scenario === 'sibling' && host.kind === 'native')
    );
  } finally {
    unsubscribe();
    await session.dispose();
    routes.delete(r.url);
    await r.close();
    assert.ok(telemetry.length);
    r.clean(telemetry, 'SDK telemetry');
  }
}

async function checkJourneys(host: Host, path: Path) {
  for (const framework of ['angular', 'react'] as const) {
    for (const item of selected) {
      const panel = item.name === 'panel-width';
      const r = await receiver(host, path, broker);
      try {
        console.log(
          'Checking',
          host.kind,
          path,
          framework,
          item.name,
          item.sliderFirst === undefined
            ? ''
            : item.sliderFirst
            ? 'slider first'
            : 'message first'
        );
        await browserTest(path, r, 731, framework, item);
        const writes = broker.seen.filter((event) => event.thread === r.thread);
        assert.deepEqual(
          writes.map((event) => event.turn),
          r.turns
        );
        assert.deepEqual(
          writes.map((event) => event.digest),
          [null, null, panel ? digest(731) : null]
        );
        assert.equal(r.references.length, Number(panel));
        await audit(host, r, 0, Number(panel));
        for (const [turn, reply] of item.replies.entries()) {
          const format = reply.startsWith('```')
            ? 'block'
            : reply.includes('```')
            ? 'mixed'
            : 'text';
          const source = panel ? 'core' : 'plan';
          const capabilities = panel ? [] : cube.selections[turn];
          console.log(
            JSON.stringify({
              framework,
              host: host.kind,
              path,
              case: item.name,
              turn: turn + 1,
              source,
              capabilities,
              writers: 1,
              selectionCalls: 0,
              format,
              ...(panel &&
                turn === 2 && {
                  saidSince: item.sliderFirst ? 1 : 0,
                  result: reply,
                }),
            })
          );
        }
        verified++;
      } finally {
        await r.close();
      }
    }
  }
}

async function matrix(host: Host, path: Path) {
  await checkJourneys(host, path);
  if (journeysOnly) return;
  const begin = broker.outcomes.length;
  const pair = await Promise.allSettled([
    test(host, path, 'apply'),
    test(host, path, 'apply'),
  ]);
  const reports = pair.map((row) => {
    if (row.status === 'rejected') throw row.reason;
    return row.value;
  });
  assert.deepEqual(broker.outcomes.slice(begin), [200, 200]);
  const cases: Scenario[] = [
    'direct',
    'disabled',
    'no-identity',
    'unknown-version',
    'stale',
    'expired',
    'outage',
    'failed',
  ];
  if (host.kind !== 'node') cases.push('sibling');
  if (host.kind === 'native') cases.push('error', 'cancel');
  for (const kind of cases) {
    await test(host, path, kind);
    assert.equal(broker.entries.size, 0);
  }
  const frameworks = ['angular', 'react'] as const;
  for (const framework of frameworks) {
    console.log('Checking', host.kind, path, framework);
    const r = await receiver(host, path, broker);
    try {
      const value = marker();
      await browserTest(path, r, value, framework);
      const observations = broker.seen.filter(
        (event) => event.thread === r.thread
      );
      assert.deepEqual(
        observations.map((o) => o.turn),
        r.turns
      );
      assert.deepEqual(
        observations.map((o) => o.digest),
        [null, digest(value), null]
      );
      await audit(host, r);
    } finally {
      await r.close();
    }
  }
  console.log(
    JSON.stringify({
      frameworks,
      host: host.kind,
      path,
      render: true,
      transmission: true,
      browser: true,
      cases,
      parallel: reports,
      capability: host.kind === 'node' ? 'fixture only' : 'local Python host',
    })
  );
}

async function main() {
  const service = await listen(broker.handle);
  const original = globalThis.fetch;
  const timer = setInterval(() => broker.sweep(), 1000);
  globalThis.fetch = async (input, init) => {
    const route = routes.get(
      new URL(input instanceof Request ? input.url : input).origin
    );
    assert.ok(route, 'Blocked a request outside the probe sessions.');
    return route(input, init);
  };
  try {
    if (!journeysOnly) await checkBroker(broker, service.url);
    for (const kind of ['native', 'agui', 'node'] as const) {
      console.log('Starting ' + kind);
      const host = await start(kind, broker, service.url);
      try {
        if (!journeysOnly) await host.selfTest();
        if (kind !== 'agui') await matrix(host, 'native');
        if (kind !== 'native') await matrix(host, 'agui');
      } finally {
        await host.stop();
      }
    }
    assert.equal(verified, 8 * selected.length);
    console.log(
      'Verified',
      verified,
      'three-turn browser journeys in eight combinations.'
    );
    assert.deepEqual(service.failures, []);
    assert.equal(broker.entries.size, 0);
  } finally {
    globalThis.fetch = original;
    clearInterval(timer);
    await Promise.all([service.close(), closeBrowser()]);
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.stack : 'Probe failed.');
  process.exitCode = 1;
});
