/* eslint-disable @typescript-eslint/no-non-null-assertion -- Test fixtures supply an explicit booking. */
import { expect, it } from 'vitest';
import {
  captureApproval,
  captureTurn,
  prepareDecision,
} from '../../shared/approval-policy';
import { createRecovery } from '../../shared/recovery';
import {
  completed,
  paused,
  receipt,
  running,
  type Snapshot,
} from './fixtures.spec-helper';

const valid = () => true;
function setup(approved = true, batch = false) {
  const snapshot = paused(batch);
  const turn = captureTurn(running(), 'thread', undefined, [])!;
  const card = captureApproval(snapshot, turn)!;
  const intent = prepareDecision(snapshot, turn, card, approved, valid)!;
  const runs = new Set(['source']);
  const tracker = createRecovery(runs);
  const start = { type: 'RUN_STARTED', threadId: 'thread', runId: 'resume' };
  const result = {
    type: 'TOOL_CALL_RESULT',
    messageId: 'authoritative-result',
    toolCallId: card.toolCallId,
    content: JSON.stringify(receipt(approved)),
  };
  const response = {
    interruptId: card.interruptId,
    status: 'resolved' as const,
    payload: { approved },
  };
  const attempt = { runId: 'resume', responses: [response] };
  function observe(value: typeof attempt = attempt) {
    tracker.observe({
      ...snapshot,
      status: 'running',
      run: { id: 'resume' },
      decision: { ...snapshot.decision!, attempt: value },
    } as Snapshot);
  }
  const done = completed(approved, batch);
  return {
    tracker,
    observe,
    snapshot,
    turn,
    card,
    intent,
    start,
    result,
    runs,
    attempt,
    response,
    done,
  };
}

for (const approved of [false, true])
  for (const batch of [false, true])
    it(
      'confirms the original choice ' + approved + ' with batch ' + batch,
      () => {
        const { tracker, observe, intent, start, result, runs, done } = setup(
          approved,
          batch
        );
        expect(tracker.begin(intent)).toBe(true);
        expect(tracker.begin(intent)).toBe(false);
        tracker.event(start);
        observe();
        observe();
        tracker.event({ ...result, toolCallId: 'lookup-call' });
        tracker.event(result);
        const verified = tracker.finish('success', done, valid);
        expect(verified?.receipt).toEqual({
          decisionId: 'book-call',
          topic: 'Q3 roadmap review',
          slot: 'Tuesday 10:00',
          status: approved ? 'booked' : 'declined',
          reservation: approved ? 'demo-book-call' : null,
        });
        expect(Object.isFrozen(verified?.receipt)).toBe(true);
        expect(runs.has('resume')).toBe(true);
        expect(tracker.begin(intent)).toBe(false);
        expect(tracker.finish('success', done, valid)).toBeUndefined();
      }
    );

it.each([
  'lost',
  'no start',
  'wrong run',
  'wrong thread',
  'no attempt',
  'different answer',
  'missing answer',
  'forwarded command',
  'child',
  'no result',
  'duplicate',
  'id',
  'content',
  'revoked',
  'abandoned',
  'seen run',
  'wrong order',
  'missing outcome',
])('keeps the decision closed without proof for %s', (failure) => {
  const {
    tracker,
    observe,
    intent,
    start,
    result,
    runs,
    attempt,
    response,
    done,
  } = setup();
  expect(tracker.begin(intent)).toBe(true);
  if (failure === 'seen run') runs.add('resume');
  if (failure === 'different answer') response.payload.approved = false;
  if (failure === 'missing answer') attempt.responses = [];
  if (failure === 'forwarded command')
    Object.assign(attempt, { forwardedProps: {} });
  if (failure !== 'no attempt') observe();
  if (failure === 'wrong run') start.runId = 'other';
  if (failure === 'wrong thread') start.threadId = 'other';
  if (failure === 'wrong order') tracker.event(result);
  if (failure !== 'no start') tracker.event(start);
  if (failure === 'child') Object.assign(result, { subagentRunId: 'child' });
  if (failure === 'duplicate') tracker.event(result);
  if (failure === 'id') result.messageId = 'other';
  if (failure === 'content') result.content += ' ';
  if (failure === 'abandoned') tracker.abandon();
  if (failure !== 'no result') tracker.event(result);
  if (failure === 'missing outcome')
    Reflect.deleteProperty(done.run!.terminal!, 'outcome');
  expect(
    tracker.finish(
      failure === 'lost' ? 'error' : 'success',
      done,
      () => failure !== 'revoked'
    )
  ).toBeUndefined();
  expect(tracker.begin(intent)).toBe(false);
});

it('rechecks the proposal, generation and native transport before answering', () => {
  const { snapshot, card, turn } = setup();
  expect(
    prepareDecision(snapshot, turn, card, true, () => false)
  ).toBeUndefined();
  const changed = { ...card, meeting: { ...card.meeting, slot: 'Thursday' } };
  expect(prepareDecision(snapshot, turn, changed, true, valid)).toBeUndefined();
  Object.assign(snapshot.decision!, { command: {} });
  expect(prepareDecision(snapshot, turn, card, true, valid)).toBeUndefined();
});
