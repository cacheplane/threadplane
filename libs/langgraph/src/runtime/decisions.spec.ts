import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreadState } from '@langchain/langgraph-sdk';
import { createSession } from './create-session';
import { controlledTransport } from './testing/controlled-transport';
import { deferred } from './testing/deferred';
import type { AgentTransport, StreamEvent } from './transport.types';

const sessions: ReturnType<typeof createSession>[] = [];
function fixture() {
  const streams: ReturnType<typeof controlledTransport<StreamEvent>>[] = [];
  const starts = Array.from({ length: 2 }, () => deferred<void>());
  const stream = vi.fn<AgentTransport['stream']>((_a, _t, _input, signal) => {
    const index = streams.length;
    const controlled = controlledTransport<StreamEvent>({ signal });
    streams.push(controlled);
    starts[index].resolve();
    return controlled.stream;
  });
  const session = createSession({ assistantId: 'a', threadId: 't', transport: { stream } });
  sessions.push(session);
  return { session, streams, started: (index = 0) => starts[index].promise };
}
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.dispose()));
});

const first = {
  id: 'd1',
  name: 'route',
  site: 'run',
  at: '2026-12-20T00:00:00.000Z',
  answers: { intent: { type: 'choice', choice: 'chat', probabilities: { chat: 0.9, filter: 0.1 } } },
  outcome: { status: 'acted', selected: ['chat'] },
};
const second = { ...first, id: 'd2', name: 'filter' };

describe('session decisions', () => {
  it('publishes the decisions list in graph values, frozen and shared while unchanged', async () => {
    const f = fixture();
    expect('decisions' in f.session.getSnapshot()).toBe(false);
    const run = f.session.submit('Hi');
    await f.started();
    f.streams[0].release({ type: 'values', data: { decisions: [first], round: 1 } });
    await vi.waitFor(() => expect(f.session.getSnapshot().decisions).toEqual([first]));
    const decisions = f.session.getSnapshot().decisions;
    expect(Object.isFrozen(decisions)).toBe(true);
    expect(Object.isFrozen(decisions?.[0])).toBe(true);
    f.streams[0].release({ type: 'values', data: { decisions: [first], round: 2 } });
    await vi.waitFor(() => expect(f.session.getSnapshot().state).toMatchObject({ round: 2 }));
    expect(f.session.getSnapshot().decisions).toBe(decisions);
    f.streams[0].finish();
    expect(await run).toBe('success');
  });

  it('keeps earlier records by reference when one is appended', async () => {
    const f = fixture();
    const run = f.session.submit('Hi');
    await f.started();
    f.streams[0].release({ type: 'values', data: { decisions: [first] } });
    await vi.waitFor(() => expect(f.session.getSnapshot().decisions).toHaveLength(1));
    const before = f.session.getSnapshot().decisions;
    f.streams[0].release({ type: 'values', data: { decisions: [first, second] } });
    await vi.waitFor(() => expect(f.session.getSnapshot().decisions).toHaveLength(2));
    const after = f.session.getSnapshot().decisions;
    expect(after).not.toBe(before);
    expect(after?.[0]).toBe(before?.[0]);
    f.streams[0].finish();
    expect(await run).toBe('success');
  });

  it('skips malformed entries and publishes an empty list as an empty frozen list', async () => {
    const f = fixture();
    const run = f.session.submit('Hi');
    await f.started();
    f.streams[0].release({ type: 'values', data: { decisions: [first, { nope: true }, 3] } });
    await vi.waitFor(() => expect(f.session.getSnapshot().decisions).toEqual([first]));
    f.streams[0].release({ type: 'values', data: { decisions: [] } });
    await vi.waitFor(() => expect(f.session.getSnapshot().decisions).toEqual([]));
    expect(Object.isFrozen(f.session.getSnapshot().decisions)).toBe(true);
    f.streams[0].finish();
    expect(await run).toBe('success');
  });

  it('has no decisions field when the values hold none', async () => {
    const f = fixture();
    const run = f.session.submit('Hi');
    await f.started();
    f.streams[0].release({ type: 'values', data: { model: 'server' } });
    f.streams[0].finish();
    expect(await run).toBe('success');
    expect('decisions' in f.session.getSnapshot()).toBe(false);
  });

  it('publishes decisions from a loaded thread history before any run', async () => {
    const saved = {
      values: { decisions: [first], messages: [{ type: 'human', id: 'u', content: 'Hi' }] },
      next: [],
      tasks: [],
    } as unknown as ThreadState;
    const stream = vi.fn<AgentTransport['stream']>(async function* () {
      /* no run */
    });
    const session = createSession({
      assistantId: 'a',
      threadId: 't',
      autoLoad: true,
      transport: { stream, getHistory: async () => [saved] },
    });
    sessions.push(session);
    await vi.waitFor(() => expect(session.getSnapshot().decisions).toEqual([first]));
    expect(stream).not.toHaveBeenCalled();
    expect(Object.isFrozen(session.getSnapshot().decisions)).toBe(true);
  });
});
