import { signal } from '@angular/core';
import type { Agent } from '@threadplane/angular';
import type { Session } from '@threadplane/ag-ui';
import {
  captureApproval,
  captureTurn,
  prepareDecision,
  type MeetingApproval,
  type MeetingSnapshot,
  type OwnedTurn,
} from '../../../shared/approval-policy';
import type { BookingReceipt } from '../../../shared/receipt';
import { createRecovery } from '../../../shared/recovery';

type Review =
  | { phase: 'idle' | 'answering' | 'invalid' | 'unknown' }
  | { phase: 'pending'; proposal: MeetingApproval }
  | { phase: 'verified'; receipt: BookingReceipt };

/** Track one injected session. A thread switch retires its pending commands. */
export function observeMeeting(agent: Agent<Session>, thread: string) {
  const epoch = agent.sessionEpoch();
  const live = () => agent.sessionEpoch() === epoch && agent.threadId() === thread;
  const review = signal<Review>({ phase: 'idle' });
  const seenRuns = new Set<string>();
  const recovery = createRecovery(seenRuns);
  const answering = () => live() && review().phase === 'answering';
  let turn: OwnedTurn | undefined;
  let prefix: MeetingSnapshot['transcript'] = [];
  let release: (() => void) | undefined;

  function snapshot(): MeetingSnapshot {
    return {
      status: agent.status(),
      decision: agent.decision(),
      run: agent.run(),
      transcript: agent.transcript(),
      subagents: agent.subagents(),
    };
  }

  async function request(send: () => ReturnType<Session['submit']>, retry = false) {
    if (!live() || agent.status() === 'running' || agent.decision()) return 'aborted' as const;
    // A new submit keeps stopped and failed turns. Retry reuses the original input.
    if (!retry) prefix = agent.transcript().filter(row => row.subagentRunId === undefined);
    const previous = agent.run()?.id;
    review.set({ phase: 'idle' });
    const result = send();
    const started = snapshot();
    const id = started.run?.id;
    turn = id && !seenRuns.has(id) ? captureTurn(started, thread, previous, prefix, live) : undefined;
    if (id) seenRuns.add(id);
    const outcome = await result;
    if (!live() || agent.run()?.id !== id || !agent.decision()) return outcome;
    const proposal = turn && captureApproval(snapshot(), turn, live);
    review.set(proposal ? { phase: 'pending', proposal } : { phase: 'invalid' });
    return outcome;
  }

  function abandon() {
    release?.();
    release = undefined;
    if (!answering()) return;
    recovery.abandon();
    review.set({ phase: 'unknown' });
  }

  function begin(shown: MeetingApproval, approved: boolean) {
    const state = review();
    if (!live() || state.phase !== 'pending' || state.proposal !== shown || !turn) return undefined;
    review.set({ phase: 'answering' });
    const intent = prepareDecision(snapshot(), turn, shown, approved, answering);
    if (intent && agent.onRawEvent && recovery.begin(intent)) {
      release = agent.onRawEvent(event => {
        if (!answering()) return;
        // The session has admitted the answer before its stream starts.
        if (event.type === 'RUN_STARTED') recovery.observe(snapshot());
        recovery.event(event);
      });
      return intent;
    }
    review.set({ phase: 'invalid' });
    return undefined;
  }

  function settle(outcome: Awaited<ReturnType<Session['resume']>>) {
    try {
      if (!answering()) return;
      const verified = recovery.finish(outcome, snapshot(), answering);
      if (verified) review.set({ phase: 'verified', receipt: verified.receipt });
    } finally {
      abandon();
    }
  }

  return { review: review.asReadonly(), request, begin, settle, abandon };
}
