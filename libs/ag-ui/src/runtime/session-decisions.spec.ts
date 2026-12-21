import { describe, expect, it } from 'vitest';
import type { RunAgentInput } from '@ag-ui/client';
import { createSession } from './create-session';
import { initialObservation, type Observation } from './session-observation';
import { createPublication } from './session-publication';

/** A publication that publishes its observation as it is. */
const observed = (initial: Parameters<typeof createPublication>[0]) =>
  createPublication(initial, (observation) => observation);

const withState = (previous: Observation, state: unknown): Observation =>
  Object.freeze({ ...previous, state: state as Observation['state'] });

const record = (id: string, choice = 'chat') => ({
  id,
  name: 'route',
  site: 'run',
  at: '2026-12-20T00:00:00.000Z',
  answers: {
    intent: {
      type: 'choice',
      choice,
      probabilities: { chat: 0.9, filter: 0.1 },
    },
  },
  outcome: { status: 'acted', selected: [choice] },
});

describe('session decisions', () => {
  it('reads records from the decisions state key, skipping junk', () => {
    const store = observed(
      initialObservation([], { decisions: [record('d1'), 'junk'] })
    );
    const decisions = store.getSnapshot().decisions;
    expect(decisions).toEqual([record('d1')]);
    expect(Object.isFrozen(decisions)).toBe(true);
    expect(Object.isFrozen(decisions?.[0])).toBe(true);
  });

  it('leaves decisions absent when the state holds no list', () => {
    const store = observed(initialObservation([], { count: 1 }));
    expect('decisions' in store.getSnapshot()).toBe(false);
    store.publish(withState(store.getSnapshot(), { decisions: 'nope' }));
    expect('decisions' in store.getSnapshot()).toBe(false);
  });

  it('keeps the list reference when the state reference is unchanged', () => {
    const store = observed(
      initialObservation([], { decisions: [record('d1')] })
    );
    const decisions = store.getSnapshot().decisions;
    store.publish(
      Object.freeze({ ...store.getSnapshot(), status: 'running' as const })
    );
    expect(store.getSnapshot().status).toBe('running');
    expect(store.getSnapshot().decisions).toBe(decisions);
  });

  it('keeps the list reference when a new state leaves the records equal', () => {
    const store = observed(
      initialObservation([], { decisions: [record('d1'), record('d2')] })
    );
    const first = store.getSnapshot().decisions;
    store.publish(
      withState(store.getSnapshot(), {
        other: 1,
        decisions: [record('d1'), record('d2')],
      })
    );
    expect(store.getSnapshot().decisions).toBe(first);
  });

  it('shares unchanged records when one record is replaced', () => {
    const store = observed(
      initialObservation([], { decisions: [record('d1'), record('d2')] })
    );
    const first = store.getSnapshot().decisions;
    store.publish(
      withState(store.getSnapshot(), {
        decisions: [record('d1'), record('d2', 'filter')],
      })
    );
    const second = store.getSnapshot().decisions;
    expect(second).not.toBe(first);
    expect(second?.[0]).toBe(first?.[0]);
    expect(second?.[1]).not.toBe(first?.[1]);
    expect(second?.[1]).toEqual(record('d2', 'filter'));
  });

  it('drops the field when the state no longer holds the key', () => {
    const store = observed(
      initialObservation([], { decisions: [record('d1')] })
    );
    store.publish(withState(store.getSnapshot(), {}));
    expect('decisions' in store.getSnapshot()).toBe(false);
  });

  it("copies the caller's state on entry, leaving the caller's objects unfrozen and unchanged", () => {
    const entry = record('d1');
    const list = [entry];
    const state = { decisions: list };
    const store = observed(initialObservation([], state));
    expect(store.getSnapshot().decisions?.[0]).not.toBe(entry);
    expect(Object.isFrozen(entry)).toBe(false);
    expect(Object.isFrozen(list)).toBe(false);
    expect(Object.isFrozen(state)).toBe(false);
    expect(entry).toEqual(record('d1'));
  });

  it('follows a server state snapshot during a run', async () => {
    const fetcher = async (_url: string, init: RequestInit) => {
      const input = JSON.parse(String(init.body)) as RunAgentInput;
      const events = [
        { type: 'RUN_STARTED', threadId: input.threadId, runId: input.runId },
        { type: 'STATE_SNAPSHOT', snapshot: { decisions: [record('d1')] } },
        { type: 'RUN_FINISHED', threadId: input.threadId, runId: input.runId },
      ];
      return new Response(
        events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
        { headers: { 'content-type': 'text/event-stream' } }
      );
    };
    const session = createSession({ threadId: 't', url: 'unused', fetch: fetcher });
    try {
      expect(await session.submit('go')).toBe('success');
      expect(session.getSnapshot().decisions).toEqual([record('d1')]);
    } finally {
      await session.dispose();
    }
  });
});
