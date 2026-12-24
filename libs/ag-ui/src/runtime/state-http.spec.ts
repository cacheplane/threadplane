import { describe, expect, it } from 'vitest';
import {
  EventType,
  type BaseEvent,
  type RunAgentInput,
  type StateDeltaEvent,
  type StateSnapshotEvent,
} from '@ag-ui/client';
import type { PlainValue } from '@threadplane/core';
import { createRun } from './create-run';
import { applyState, ownState, requestState } from './state';
import { deadline, deferred, serveRun } from './testing/http-fixture';

const bounded = deadline(1500, 'State HTTP milestone timed out');
const serve = () => serveRun<unknown>('/state', bounded);

function input(state: unknown, runId = 'run'): RunAgentInput {
  return {
    threadId: 'thread',
    runId,
    state,
    messages: [{ id: 'user', role: 'user', content: 'hello' }],
    tools: [],
    context: [],
    forwardedProps: { mode: 'state' },
  };
}
const started = {
  type: EventType.RUN_STARTED,
  threadId: 'thread',
  runId: 'run',
};
const finished = {
  type: EventType.RUN_FINISHED,
  threadId: 'thread',
  runId: 'run',
};

function stateEvent(
  event: BaseEvent
): event is StateSnapshotEvent | StateDeltaEvent {
  return (
    event.type === EventType.STATE_SNAPSHOT ||
    event.type === EventType.STATE_DELTA
  );
}

describe('private owned state over actual HTTP', () => {
  it('observes incremental owned state, closes held SSE, and sends exact final JSON-compatible state in a new request', async () => {
    const server = await serve();
    const factory = createRun({ url: server.url });
    const events: BaseEvent[] = [];
    const observations: PlainValue[] = [];
    const snapshotSeen = deferred<void>();
    const deltaSeen = deferred<void>();
    let latest = ownState({ initial: true });
    let settled = false;
    const handle = factory.start(input(requestState(latest)), (event) => {
      events.push(event);
      if (stateEvent(event)) {
        latest = applyState(latest, event);
        observations.push(latest);
        if (event.type === EventType.STATE_SNAPSHOT) snapshotSeen.resolve();
        else deltaSeen.resolve();
      }
    });
    const done = handle.done.then((result) => {
      settled = true;
      return result;
    });
    let second: ReturnType<typeof factory.start> | undefined;
    try {
      const exchange = await server.next();
      const snapshot = {
        count: 1,
        items: [{ value: 'first' }],
        nullable: null,
      };
      exchange.send(started, { type: EventType.STATE_SNAPSHOT, snapshot });
      await bounded(snapshotSeen.promise);
      expect(latest).toStrictEqual(snapshot);
      expect(Object.isFrozen(latest)).toBe(true);
      expect(Object.isFrozen((latest as typeof snapshot).items[0])).toBe(true);
      expect(settled).toBe(false);
      exchange.send({
        type: EventType.STATE_DELTA,
        delta: [
          { op: 'replace', path: '/count', value: 2 },
          { op: 'add', path: '/items/-', value: { value: 'second' } },
        ],
      });
      await bounded(deltaSeen.promise);
      const expected = {
        count: 2,
        items: [{ value: 'first' }, { value: 'second' }],
        nullable: null,
      };
      expect(latest).toStrictEqual(expected);
      expect(observations[0]).toStrictEqual(snapshot);
      expect(Object.isFrozen((latest as typeof expected).items[1])).toBe(true);
      expect(settled).toBe(false);
      exchange.send(finished);
      expect(await bounded(done)).toEqual({
        outcome: 'success',
        fetchInvoked: true,
      });
      await bounded(exchange.closed);
      expect(exchange.response.destroyed).toBe(true);
      expect(events.map((event) => event.type)).toEqual([
        'RUN_STARTED',
        'STATE_SNAPSHOT',
        'STATE_DELTA',
        'RUN_FINISHED',
      ]);
      const outgoing = input(requestState(latest), 'second');
      const expectedBody = input(expected, 'second');
      second = factory.start(outgoing, () => undefined);
      const secondDone = second.done.then((result) => result);
      (outgoing.state as typeof expected).items[0].value = 'caller changed';
      const next = await server.next(1);
      expect(next.body).toStrictEqual(expectedBody);
      expect(latest).toStrictEqual(expected);
      expect(observations[0]).toStrictEqual(snapshot);
      next.send(
        { ...started, runId: 'second' },
        { ...finished, runId: 'second' }
      );
      expect(await bounded(secondDone)).toEqual({
        outcome: 'success',
        fetchInvoked: true,
      });
      await bounded(next.closed);
      expect(server.exchanges).toHaveLength(2);
    } finally {
      handle.abort();
      second?.abort();
      await server.close();
    }
  });

  it.each(['replace', 'copy'] as const)(
    'failed %s batch keeps the last valid state and callback error wins over later finish',
    async (op) => {
      const server = await serve();
      const events: BaseEvent[] = [];
      let latest = ownState({ initial: true });
      let lastValid = latest;
      let callbackError: unknown;
      const handle = createRun({ url: server.url }).start(
        input(requestState(latest)),
        (event) => {
          events.push(event);
          if (stateEvent(event)) {
            try {
              latest = applyState(latest, event);
              lastValid = latest;
            } catch (error) {
              callbackError = error;
              throw error;
            }
          }
        }
      );
      const done = handle.done.then((result) => result);
      try {
        const exchange = await server.next();
        const snapshot = { count: 1, items: [{ value: 'before' }] };
        exchange.send(
          started,
          { type: EventType.STATE_SNAPSHOT, snapshot },
          {
            type: EventType.STATE_DELTA,
            delta: [
              { op: 'replace', path: '/items/0/value', value: 'partial' },
              op === 'replace'
                ? { op, path: '/missing', value: 9 }
                : { op, from: '/missing', path: '/copied' },
            ],
          },
          finished
        );
        const result = await bounded(done);
        expect(result.outcome).toBe('error');
        if (result.outcome === 'error')
          expect(result.error).toBe(callbackError);
        expect(callbackError).toBeInstanceOf(Error);
        expect(latest).toBe(lastValid);
        expect(latest).toStrictEqual(snapshot);
        expect(Object.isFrozen((latest as typeof snapshot).items[0])).toBe(
          true
        );
        expect(events.map((event) => event.type)).toEqual([
          'RUN_STARTED',
          'STATE_SNAPSHOT',
          'STATE_DELTA',
        ]);
        await bounded(exchange.closed);
        expect(exchange.response.destroyed).toBe(true);
        expect(await handle.done).toBe(result);
        expect(server.exchanges).toHaveLength(1);
      } finally {
        handle.abort();
        await server.close();
      }
    }
  );
});
