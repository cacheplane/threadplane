import { expect, it, vi } from 'vitest';
import type { AgentDecision, CompleteOutcome } from '@threadplane/core';
import { createDecisionsApplication, type DecisionsSession, type DecisionsToolCatalog } from './application';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  void promise.catch(() => undefined);
  return { promise, resolve, reject };
}
const weather = { airport: 'SFO', temperatureC: 18, conditions: 'Fog', windKts: 12 };
const decision = (id: string): AgentDecision => ({
  id, name: 'choose-components', site: 'run', at: '2026-12-20T00:00:00Z',
  answers: { weather_card: { type: 'yesNo', probability: 0.9 } },
  outcome: { status: 'acted', selected: ['weather_card'] },
});
function setup() {
  const creation = deferred<string>();
  let run = deferred<CompleteOutcome>();
  let state: ReturnType<DecisionsSession['getSnapshot']> = Object.freeze({
    status: 'idle', messages: [], toolCalls: [], interrupts: [],
  });
  let catalog: DecisionsToolCatalog | undefined;
  const observers = new Set<() => void>();
  const release = vi.fn();
  const session: DecisionsSession = {
    getSnapshot: () => state,
    subscribe: vi.fn((notify) => {
      observers.add(notify);
      return () => { observers.delete(notify); release(); };
    }),
    submit: vi.fn(() => run.promise),
    stop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
  };
  const createThread = vi.fn((_signal: AbortSignal) => creation.promise);
  const sessionFactory = vi.fn((_id: string, tools: DecisionsToolCatalog) => {
    catalog = tools;
    return session;
  });
  const application = createDecisionsApplication({ createThread, sessionFactory });
  function replace(update: Partial<typeof state>, notify = true) {
    state = Object.freeze({ ...state, ...update });
    if (notify) for (const observer of observers) observer();
  }
  async function start() {
    const pending = application.submit('Weather at SFO');
    creation.resolve('confirmed-thread');
    await Promise.resolve();
    return { pending };
  }
  return {
    application, session, creation, createThread, sessionFactory, replace, release, start,
    get tools() { return catalog!; },
    get run() { return run; },
    nextRun() { run = deferred<CompleteOutcome>(); },
  };
}

it('starts empty and ignores blank text', async () => {
  const h = setup();
  expect(h.application.getSnapshot()).toMatchObject({
    creation: 'idle', rows: [], shown: [], decisions: undefined, busy: false,
    canSubmit: true, outcome: null, error: null,
  });
  await h.application.submit('  ');
  expect(h.createThread).not.toHaveBeenCalled();
});

it('admits one command synchronously and confirms one session with the four terminal components', async () => {
  const h = setup();
  const pending = h.application.submit('Weather');
  expect(h.application.getSnapshot()).toMatchObject({ busy: true, canSubmit: false, creation: 'pending' });
  await h.application.submit('Duplicate');
  expect(h.createThread).toHaveBeenCalledTimes(1);
  h.creation.resolve('confirmed-thread');
  await Promise.resolve();
  expect(h.sessionFactory).toHaveBeenCalledWith('confirmed-thread', expect.objectContaining({
    weather_card: expect.objectContaining({ followUp: false }),
    flight_status: expect.objectContaining({ followUp: false }),
    departures_board: expect.objectContaining({ followUp: false }),
    airport_info: expect.objectContaining({ followUp: false }),
  }));
  expect(h.session.submit).toHaveBeenCalledTimes(1);
  h.run.resolve('success');
  await pending;
  expect(h.application.getSnapshot()).toMatchObject({ busy: false, canSubmit: true, outcome: 'success' });
});

it('reuses the confirmed thread after successful turns', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.run.resolve('success');
  await pending;
  h.nextRun();
  const second = h.application.submit('Another request');
  h.run.resolve('success');
  await second;
  expect(h.createThread).toHaveBeenCalledTimes(1);
  expect(h.sessionFactory).toHaveBeenCalledTimes(1);
  expect(h.session.submit).toHaveBeenCalledTimes(2);
});

it('projects the transcript and the components shown', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.replace({ messages: [{ id: 'reply', role: 'assistant', content: 'Here it is.', delivery: { generation: 'run', phase: 'streaming' } }] });
  expect(h.application.getSnapshot().rows).toHaveLength(1);
  await h.tools.weather_card.handler(weather, { signal: new AbortController().signal });
  expect(h.application.getSnapshot().shown).toEqual([{ id: expect.any(String), component: 'weather_card', props: weather }]);
  h.run.resolve('success');
  await pending;
  expect(h.application.getSnapshot().shown).toHaveLength(1);
});

it("exposes the session's decisions in the application snapshot and the agent view", async () => {
  const h = setup();
  const { pending } = await h.start();
  const decisions = Object.freeze([decision('d1')]);
  h.replace({ decisions });
  expect(h.application.getSnapshot().decisions).toBe(decisions);
  expect(h.application.agent.getSnapshot().decisions).toBe(decisions);
  h.run.resolve('success');
  await pending;
  expect(h.application.agent.getSnapshot().decisions).toBe(decisions);
});

it('republishes the agent view when only the decisions change', async () => {
  const h = setup();
  const { pending } = await h.start();
  const notify = vi.fn();
  h.application.agent.subscribe(notify);
  h.replace({ decisions: Object.freeze([decision('d1')]) });
  const first = h.application.agent.getSnapshot();
  const next = Object.freeze([decision('d1'), decision('d2')]);
  h.replace({ decisions: next });
  const second = h.application.agent.getSnapshot();
  expect(notify).toHaveBeenCalledTimes(2);
  expect(second).not.toBe(first);
  expect(second.decisions).toBe(next);
  expect(second.messages).toBe(first.messages);
  // An unrelated update still notifies once, but keeps the same view, so
  // Chat's snapshot comparison finds nothing to re-render.
  h.replace({ interrupts: [] });
  expect(notify).toHaveBeenCalledTimes(3);
  expect(h.application.agent.getSnapshot()).toBe(second);
  h.run.resolve('success');
  await pending;
});

it('Stop aborts the command and requires a new conversation', async () => {
  const h = setup();
  const { pending } = await h.start();
  await h.application.stop();
  h.run.resolve('aborted');
  await pending;
  expect(h.session.stop).toHaveBeenCalledTimes(1);
  expect(h.application.getSnapshot()).toMatchObject({ busy: false, canSubmit: false, outcome: 'aborted' });
  await h.application.submit('No replay');
  expect(h.session.submit).toHaveBeenCalledTimes(1);
});

it('Stop during creation prevents a late confirmed session from dispatching', async () => {
  const h = setup();
  const pending = h.application.submit('Weather');
  await h.application.stop();
  h.creation.resolve('late-thread');
  await pending;
  expect(h.sessionFactory).not.toHaveBeenCalled();
  expect(h.application.getSnapshot()).toMatchObject({ creation: 'unconfirmed', outcome: 'aborted', canSubmit: false });
});

it('a failed creation remains unconfirmed and is not retried', async () => {
  const h = setup();
  const pending = h.application.submit('Weather');
  h.creation.reject(new Error('Ambiguous creation'));
  await pending;
  await h.application.submit('No retry');
  expect(h.createThread).toHaveBeenCalledTimes(1);
  expect(h.sessionFactory).not.toHaveBeenCalled();
  expect(h.application.getSnapshot()).toMatchObject({ creation: 'unconfirmed', outcome: 'error', canSubmit: false });
});

it.each(['paused', 'error', 'aborted', 'interrupted'] as const)('requires reset after outcome %s', async (outcome) => {
  const h = setup();
  const { pending } = await h.start();
  h.run.resolve(outcome);
  await pending;
  await h.application.submit('No replay');
  expect(h.application.getSnapshot()).toMatchObject({ busy: false, canSubmit: false, outcome });
  expect(h.session.submit).toHaveBeenCalledTimes(1);
});

it.each([null, { kind: 'unknown' }])('blocks every root pause before command effects: %j', async (value) => {
  const h = setup();
  h.replace({ interrupts: [{ value }] });
  const { pending } = await h.start();
  await pending;
  expect(h.session.submit).not.toHaveBeenCalled();
  expect(h.application.getSnapshot().canSubmit).toBe(false);
});

it.each([
  { id: 'x', name: 'weather_card', args: weather, status: 'pending' as const },
  { id: 'x', name: 'weather_card', args: weather, status: 'running' as const },
  { id: 'x', name: 'unknown', args: {}, status: 'complete' as const, result: {} },
  { id: 'x', name: 'constructor', args: {}, status: 'complete' as const, result: {} },
])('blocks unresolved or unknown tools even after nominal success: %j', async (tool) => {
  const h = setup();
  const { pending } = await h.start();
  h.replace({ toolCalls: [tool] });
  h.run.resolve('success');
  await pending;
  await h.application.submit('No replay');
  expect(h.application.getSnapshot().canSubmit).toBe(false);
  expect(h.session.submit).toHaveBeenCalledTimes(1);
});

it('allows a new turn after a conclusive handled tool error', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.replace({ toolCalls: [{ id: 'x', name: 'weather_card', args: {}, status: 'error', error: 'Invalid arguments' }] });
  h.run.resolve('success');
  await pending;
  expect(h.application.getSnapshot().canSubmit).toBe(true);
});

it('blocks an assistant call reference omitted by the typed session observation', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.replace({ messages: [{ id: 'unsupported', role: 'assistant', content: '', toolCallIds: ['server-unknown'], delivery: { generation: 'run', phase: 'complete', outcome: 'success' } }] });
  h.run.resolve('success'); await pending;
  expect(h.application.getSnapshot().canSubmit).toBe(false);
});

it('permits resolved component call references retained in the transcript', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.replace({
    messages: [{ id: 'supported', role: 'assistant', content: '', toolCallIds: ['weather-owned'], delivery: { generation: 'run', phase: 'complete', outcome: 'success' } }],
    toolCalls: [{ id: 'weather-owned', name: 'weather_card', args: weather, status: 'complete', result: { shown: true } }],
  });
  h.run.resolve('success'); await pending;
  expect(h.application.getSnapshot().canSubmit).toBe(true);
});

it('rechecks unresolved observations even when a notification was missed', async () => {
  const h = setup();
  const { pending } = await h.start();
  h.run.resolve('success');
  await pending;
  h.replace({ toolCalls: [{ id: 'x', name: 'unknown', args: {}, status: 'pending' }] }, false);
  await h.application.submit('No replay');
  expect(h.session.submit).toHaveBeenCalledTimes(1);
  expect(h.application.getSnapshot().canSubmit).toBe(false);
});

it('disposal during creation fences its late completion', async () => {
  const h = setup();
  const pending = h.application.submit('Weather');
  await h.application.dispose();
  h.creation.resolve('late-thread');
  await pending;
  expect(h.sessionFactory).not.toHaveBeenCalled();
});

it('disposal releases observation and fences rows and decisions before async session cleanup', async () => {
  const h = setup();
  const cleanup = deferred<void>();
  vi.mocked(h.session.dispose).mockImplementation(() => cleanup.promise);
  const { pending } = await h.start();
  const disposal = h.application.dispose();
  const snapshot = h.application.getSnapshot();
  const view = h.application.agent.getSnapshot();
  h.replace({ decisions: [decision('late')], messages: [{ id: 'late', role: 'assistant', content: 'Late', delivery: { generation: 'old', phase: 'complete' } }] });
  expect(h.application.getSnapshot()).toBe(snapshot);
  expect(h.application.agent.getSnapshot()).toBe(view);
  await expect(h.tools.weather_card.handler(weather, { signal: new AbortController().signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(h.release).toHaveBeenCalledTimes(1);
  cleanup.resolve();
  await disposal;
  h.run.resolve('success');
  await pending;
  expect(h.session.dispose).toHaveBeenCalledTimes(1);
});

it('routes Chat submit and stop through the owner and never lets Chat dispose it', async () => {
  const h = setup();
  const submitted = h.application.agent.submit('Weather');
  h.creation.resolve('confirmed-thread');
  await Promise.resolve(); await Promise.resolve();
  expect(h.session.submit).toHaveBeenCalledWith('Weather', expect.anything());
  await h.application.agent.stop();
  expect(h.session.stop).toHaveBeenCalledTimes(1);
  h.run.resolve('aborted');
  expect(await submitted).toBe('aborted');
  await h.application.agent.dispose();
  expect(h.session.dispose).not.toHaveBeenCalled();
});
