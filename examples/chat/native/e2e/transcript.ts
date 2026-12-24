import { expect, type Locator } from '@playwright/test';
import assert from 'node:assert/strict';

// Keep this expected wire format independent of the installed consumer's tools.
function assertRunPayload(payload: unknown, content: string) {
  const id = (payload as { input: { messages: readonly { id: unknown }[] } })
    .input.messages[0].id;
  assert.ok(typeof id === 'string');
  assert.match(
    id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );
  assert.deepEqual(payload, {
    assistant_id: 'assistant',
    input: {
      messages: [{ type: 'human', id, content }],
      client_tools: [
        {
          name: 'show_trip_summary',
          description:
            'Show a supplied trip recap with days and places. This terminal summary needs no follow-up; it does not plan or change an itinerary.',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    day: { type: 'integer', minimum: 1 },
                    places: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['day', 'places'],
                },
              },
              note: { type: 'string' },
            },
            required: ['title', 'days'],
          },
        },
      ],
    },
    stream_mode: [
      'values',
      'messages-tuple',
      'updates',
      'custom',
      'checkpoints',
    ],
    stream_subgraphs: true,
    stream_resumable: true,
    on_disconnect: 'continue',
  });
}

export function assertContinuationPayload(payload: unknown) {
  assertRunPayload(payload, 'Continue this conversation.');
}

export function assertIndexedPayload(index: number) {
  return (payload: unknown) => assertRunPayload(payload, `Request ${index}`);
}

export const historyFor = (saved: readonly unknown[]) => (id: string) => ({
  method: 'POST',
  path: `/api/threads/${id}/history`,
  payload: { limit: 10 },
  body: [
    {
      values: { messages: saved },
      next: [],
      tasks: [],
      checkpoint: {
        thread_id: id,
        checkpoint_ns: '',
        checkpoint_id: 'saved',
      },
      parent_checkpoint: null,
      metadata: { source: 'input', step: 0, parents: {} },
      created_at: '2026-09-30T00:00:00.000Z',
    },
  ],
});

export const upwardScrollFor =
  (list: Locator, geometry: (list: Locator) => Promise<{ top: number }>) =>
  async (action: () => Promise<void>, target?: number) => {
    const start = (await geometry(list)).top;
    // Every call starts with real scrollable distance, so Home/wheel cannot
    // be a no-op. Ignore unrelated scrollend events until this gesture moved.
    expect(start).toBeGreaterThan(0);
    const completion = await list.evaluateHandle(
      (el, { start, target }) => {
        let release = () => {};
        const done = new Promise<void>((resolve) => {
          const end = () => {
            if (
              el.scrollTop < start &&
              (target === undefined || el.scrollTop === target)
            )
              resolve();
          };
          el.addEventListener('scrollend', end);
          release = () => el.removeEventListener('scrollend', end);
        });
        return { done, release };
      },
      { start, target }
    );
    try {
      await action();
      await completion.evaluate(({ done }) => done);
    } finally {
      try {
        await completion.evaluate(({ release }) => release());
      } finally {
        await completion.dispose();
      }
    }
  };
