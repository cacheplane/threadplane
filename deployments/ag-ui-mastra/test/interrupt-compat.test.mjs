// Unit tests for the 1.x interrupt wire compatibility layer. The fixtures are
// the shapes @ag-ui/mastra 1.1.5 put on the wire (measured against the same
// scripted model both before and after the 2.x upgrade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interruptNotices, withNativeResume } from '../interrupt-compat.mjs';

const RESUME_SCHEMA =
  '{"type":"object","properties":{"approved":{"type":"boolean"}},"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}';

function suspendFinished() {
  return {
    type: 'RUN_FINISHED',
    threadId: 't1',
    runId: 'r1',
    outcome: {
      type: 'interrupt',
      interrupts: [
        {
          id: 'r1::call_1',
          reason: 'mastra:tool_suspend',
          toolCallId: 'call_1',
          responseSchema: JSON.parse(RESUME_SCHEMA),
          metadata: {
            mastra: {
              type: 'mastra_suspend',
              toolName: 'reserve_campsite',
              suspendPayload: { site: 'North Pines', nights: 2, total_usd: 90 },
              args: { site: 'North Pines', nights: 2 },
              resumeSchema: RESUME_SCHEMA,
              runId: 'r1',
            },
          },
        },
      ],
    },
  };
}

function input(extra = {}) {
  return {
    threadId: 't1',
    runId: 'r2',
    state: {},
    messages: [{ id: 'u1', role: 'user', content: 'Reserve it.' }],
    tools: [],
    context: [],
    forwardedProps: {},
    ...extra,
  };
}

// ── notice ─────────────────────────────────────────────────────────────────
test('a suspend outcome yields the 1.x on_interrupt notice, byte for byte', () => {
  const notices = interruptNotices(suspendFinished());
  assert.equal(notices.length, 1);
  assert.equal(notices[0].type, 'CUSTOM');
  assert.equal(notices[0].name, 'on_interrupt');
  // The exact string 1.1.5 emitted for this suspend (key order included).
  assert.equal(
    notices[0].value,
    JSON.stringify({
      type: 'mastra_suspend',
      toolCallId: 'call_1',
      toolName: 'reserve_campsite',
      suspendPayload: { site: 'North Pines', nights: 2, total_usd: 90 },
      args: { site: 'North Pines', nights: 2 },
      resumeSchema: RESUME_SCHEMA,
      runId: 'r1',
    }),
  );
});

test('an approval-gate outcome yields the approval notice shape', () => {
  const event = suspendFinished();
  event.outcome.interrupts[0] = {
    id: 'mastra-approval::r1::call_1',
    reason: 'mastra:tool_approval',
    toolCallId: 'call_1',
    metadata: {
      mastra: {
        type: 'mastra_tool_approval',
        toolName: 'record_expense',
        args: { amount: 5 },
        resumeSchema: RESUME_SCHEMA,
        runId: 'r1',
      },
    },
  };
  const [notice] = interruptNotices(event);
  assert.deepEqual(JSON.parse(notice.value), {
    type: 'mastra_tool_approval',
    toolCallId: 'call_1',
    toolName: 'record_expense',
    args: { amount: 5 },
    resumeSchema: RESUME_SCHEMA,
    runId: 'r1',
  });
});

test('events that are not a Mastra interrupt outcome yield no notice', () => {
  assert.deepEqual(interruptNotices({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1' }), []);
  assert.deepEqual(interruptNotices({ type: 'RUN_FINISHED', threadId: 't1', runId: 'r1' }), []);
  assert.deepEqual(
    interruptNotices({ type: 'RUN_FINISHED', outcome: { type: 'success', pendingToolCallIds: ['c'] } }),
    [],
  );
  assert.deepEqual(interruptNotices({ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }), []);
  assert.deepEqual(
    interruptNotices({
      type: 'RUN_FINISHED',
      outcome: { type: 'interrupt', interrupts: [{ id: 'x', reason: 'other', toolCallId: 'c' }] },
    }),
    [],
  );
  assert.deepEqual(interruptNotices(undefined), []);
});

// ── resume ─────────────────────────────────────────────────────────────────
test('a command resume becomes the one top-level resume entry', () => {
  const legacy = input({
    forwardedProps: {
      command: { resume: { approved: true }, interruptEvent: { toolCallId: 'call_1', runId: 'r1' } },
    },
  });
  const out = withNativeResume(legacy);
  assert.deepEqual(out.resume, [
    { interruptId: 'r1::call_1', status: 'resolved', payload: { approved: true } },
  ]);
  // Everything else is carried over, and the request object is not mutated.
  assert.deepEqual({ ...out, resume: undefined }, { ...legacy, resume: undefined });
  assert.equal(legacy.resume, undefined);
});

test('the rebuilt interrupt id is the one the outcome carried', () => {
  const finished = suspendFinished();
  const notice = JSON.parse(interruptNotices(finished)[0].value);
  const out = withNativeResume(
    input({
      forwardedProps: {
        command: { resume: { approved: false }, interruptEvent: { toolCallId: notice.toolCallId, runId: notice.runId } },
      },
    }),
  );
  assert.equal(out.resume[0].interruptId, finished.outcome.interrupts[0].id);
});

test('an interruptEvent sent as a JSON string is read', () => {
  const out = withNativeResume(
    input({
      forwardedProps: {
        command: { resume: 'ok', interruptEvent: JSON.stringify({ toolCallId: 'call_1', runId: 'r1' }) },
      },
    }),
  );
  assert.deepEqual(out.resume, [{ interruptId: 'r1::call_1', status: 'resolved', payload: 'ok' }]);
});

test('an approval interruptEvent addresses the approval interrupt id', () => {
  const out = withNativeResume(
    input({
      forwardedProps: {
        command: {
          resume: { approved: true },
          interruptEvent: { type: 'mastra_tool_approval', toolCallId: 'call_1', runId: 'r1' },
        },
      },
    }),
  );
  assert.equal(out.resume[0].interruptId, 'mastra-approval::r1::call_1');
});

test('a legacy resume of false declines: a cancelled entry', () => {
  const out = withNativeResume(
    input({
      forwardedProps: { command: { resume: false, interruptEvent: { toolCallId: 'call_1', runId: 'r1' } } },
    }),
  );
  assert.deepEqual(out.resume, [{ interruptId: 'r1::call_1', status: 'cancelled' }]);
});

test('top-level resume entries win over a command', () => {
  const native = input({
    resume: [{ interruptId: 'r1::call_9', status: 'resolved', payload: 1 }],
    forwardedProps: {
      command: { resume: { approved: true }, interruptEvent: { toolCallId: 'call_1', runId: 'r1' } },
    },
  });
  assert.equal(withNativeResume(native), native);
});

test('requests without a complete command are returned untouched', () => {
  for (const request of [
    input(),
    input({ forwardedProps: undefined }),
    input({ forwardedProps: { command: { resume: { approved: true } } } }),
    input({ forwardedProps: { command: { interruptEvent: { toolCallId: 'c', runId: 'r' } } } }),
    input({ resume: [] }),
    undefined,
    null,
    [],
  ]) {
    assert.equal(withNativeResume(request), request);
  }
});

test('a malformed interruptEvent is rejected, as the 1.x bridge rejected it', () => {
  const bad = (interruptEvent) =>
    input({ forwardedProps: { command: { resume: { approved: true }, interruptEvent } } });
  assert.throws(() => withNativeResume(bad('{not json')), /malformed JSON/);
  assert.throws(() => withNativeResume(bad({ toolCallId: 'call_1' })), /missing toolCallId or runId/);
  assert.throws(() => withNativeResume(bad({ runId: 'r1' })), /missing toolCallId or runId/);
  assert.throws(() => withNativeResume(bad({ toolCallId: '', runId: 'r1' })), /missing toolCallId or runId/);
  assert.throws(() => withNativeResume(bad('"text"')), /missing toolCallId or runId/);
});
