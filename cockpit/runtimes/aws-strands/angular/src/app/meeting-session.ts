import { signal } from '@angular/core';
import type { Session } from '@threadplane/ag-ui';
import {
  captureApproval,
  captureTurn,
  prepareDecision,
  sameApproval,
  type MeetingApproval,
  type NativeSnapshot,
  type OwnedTurn,
} from '../../../shared/approval-policy';
import type { BookingReceipt } from '../../../shared/receipt';
import { createRecovery } from '../../../shared/recovery';

type Review =
  | { phase: 'idle' | 'answering' | 'invalid' | 'unknown' }
  | { phase: 'pending'; proposal: MeetingApproval }
  | { phase: 'verified'; receipt: BookingReceipt };

/** Observe the native session before Angular presents its fields as signals. */
export function observeMeeting(session: Session) {
  const thread = session.threadId;
  if (!thread) throw new Error('A meeting requires a thread.');
  const review = signal<Review>({ phase: 'idle' });
  const seenRuns = new Set<string>();
  const recovery = createRecovery(seenRuns);
  let prefix: NativeSnapshot['transcript'] = [];
  let previous: string | undefined;
  let turn: OwnedTurn | undefined;
  let disposed = false;
  const live = () => !disposed;
  const answering = () => live() && review().phase === 'answering';

  // Suggestions and typed messages both pass through this subscription.
  const releaseEvents = session.onRawEvent?.(recovery.event);
  const release = session.subscribe(() => {
    const state = review();
    if (disposed || state.phase === 'unknown' || state.phase === 'invalid') return;
    const snapshot = session.getSnapshot();
    if (state.phase === 'answering') {
      recovery.observe(snapshot);
      return;
    }

    const run = snapshot.run;
    if (snapshot.status === 'running' && run && run.id !== previous) {
      review.set({ phase: 'idle' });
      turn = seenRuns.has(run.id)
        ? undefined
        : captureTurn(snapshot, thread, previous, prefix, live);
      seenRuns.add(run.id);
      previous = run.id;
      return;
    }
    if (snapshot.status !== 'idle') return;
    if (snapshot.decision) {
      const proposal = turn && releaseEvents && captureApproval(snapshot, turn, live);
      if (!proposal || (state.phase === 'pending' && !sameApproval(state.proposal, proposal))) {
        const attempted = snapshot.decision.kind === 'native' && snapshot.decision.attempt;
        review.set({ phase: attempted ? 'unknown' : 'invalid' });
      } else if (state.phase !== 'pending') {
        review.set({ phase: 'pending', proposal });
      }
    } else if (run?.outcome === 'success') {
      // Ordinary chat turns, including specialist research, have no decision.
      prefix = snapshot.transcript.filter(row => row.subagentRunId === undefined);
      turn = undefined;
    }
  });

  function abandon() {
    if (!answering()) return;
    recovery.abandon();
    review.set({ phase: 'unknown' });
  }

  function begin(shown: MeetingApproval, approved: boolean) {
    const state = review();
    if (!live() || state.phase !== 'pending' || state.proposal !== shown || !turn) return undefined;
    review.set({ phase: 'answering' });
    const intent = prepareDecision(session.getSnapshot(), turn, shown, approved, answering);
    if (intent && recovery.begin(intent)) return intent;
    review.set({ phase: 'invalid' });
    return undefined;
  }

  function settle(outcome: unknown) {
    if (!answering()) return;
    const verified = recovery.finish(outcome, session.getSnapshot(), answering);
    if (!verified) return abandon();
    prefix = verified.transcript;
    turn = undefined;
    review.set({ phase: 'verified', receipt: verified.receipt });
  }

  return {
    ...session,
    meeting: { review: review.asReadonly(), begin, settle, abandon },
    async dispose() {
      if (disposed) return;
      disposed = true;
      recovery.abandon();
      try {
        release();
      } finally {
        try {
          releaseEvents?.();
        } finally {
          await session.dispose();
        }
      }
    },
  };
}

export type MeetingSession = ReturnType<typeof observeMeeting>;
