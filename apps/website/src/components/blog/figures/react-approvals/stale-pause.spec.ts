import { describe, expect, it } from 'vitest';

/**
 * The post tells Angular readers that `resume(responses, { pause })` refuses
 * an answer aimed at a pause that is no longer pending. This drives the real
 * AG-UI session against an in-process agent that pauses on the same
 * interrupt id every time, the case a card's displayed fields can't tell apart.
 */
describe('resume with the pause option', () => {
  it('refuses an answer for an earlier pause and sends nothing', async () => {
    const { createSession } = await import('@threadplane/ag-ui');
    const { AbstractAgent, EventType } = await import('@ag-ui/client');
    const { Observable } = await import('rxjs');

    let runs = 0;
    class PausingAgent extends AbstractAgent {
      run(input: { threadId: string; runId: string }) {
        runs += 1;
        return new Observable<never>((subscriber) => {
          const next = subscriber.next.bind(subscriber) as (event: unknown) => void;
          next({ type: EventType.RUN_STARTED, threadId: input.threadId, runId: input.runId });
          next({
            type: EventType.RUN_FINISHED,
            threadId: input.threadId,
            runId: input.runId,
            outcome: { type: 'interrupt', interrupts: [{ id: 'refund', reason: 'approval' }] },
          });
          subscriber.complete();
        });
      }
    }

    const session = createSession({ agent: new PausingAgent() as never });
    const yes = [{ interruptId: 'refund', status: 'resolved' as const, value: { approved: true } }];

    expect(await session.submit('Refund 40 to customer C-42 for a duplicate charge.')).toBe('paused');
    const first = session.getSnapshot().decision;
    if (first?.kind !== 'native') throw new Error('No pause.');

    // The first card answers, and the backend pauses again on the same interrupt id.
    expect(await session.resume(yes, { pause: first.id })).toBe('paused');
    const second = session.getSnapshot().decision;
    if (second?.kind !== 'native') throw new Error('No pause.');
    expect(second.id).not.toBe(first.id);
    expect(runs).toBe(2);

    // A card that outlived the first pause can't answer the second.
    await expect(session.resume(yes, { pause: first.id })).rejects.toThrow('Stale pause');
    expect(runs).toBe(2);
    expect(session.getSnapshot().decision).toBe(second);
  });
});
