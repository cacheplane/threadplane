import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EventType as E } from '@ag-ui/client';
import type { Session } from '@threadplane/ag-ui';
import type { CompleteOutcome } from '@threadplane/core';
import { describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: drives the example's own application to prove the figures; no production dependency.
import { createInterruptsApplication } from '../../../../../../../cockpit/ag-ui/interrupts/react/src/application';
import { refundScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const app = read('cockpit/ag-ui/interrupts/react/src/app.tsx');
const application = read('cockpit/ag-ui/interrupts/react/src/application.ts');
const graph = read('cockpit/ag-ui/interrupts/python/src/graph.py');
const receiptTests = read('cockpit/ag-ui/interrupts/python/tests/test_refund_receipt.py');
const createRun = read('libs/ag-ui/src/runtime/create-run.ts');
const angular = read('cockpit/ag-ui/interrupts/angular/src/app/interrupts.component.ts');
const post = read('apps/website/content/blog/2026-12-14-react-ag-ui-approvals.mdx').split('\n---\n').slice(1).join('\n---\n');

type Snapshot = ReturnType<Session['getSnapshot']>;

/**
 * A scripted native AG-UI session, in the shape of the example's own
 * application.spec.ts fixture, pausing for the post's refund.
 */
function scriptedSession(threadId: string) {
  let snapshot: Snapshot = { status: 'idle', transcript: [], state: {}, subagents: [] };
  let count = 0;
  let settle: ((outcome: CompleteOutcome) => void) | undefined;
  const listeners = new Set<() => void>();
  const publish = (update: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...update };
    for (const notify of listeners) notify();
  };
  const pending = () =>
    new Promise<CompleteOutcome>((resolve) => {
      settle = resolve;
    });
  const session = {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    submit: vi.fn((text: string) => {
      const done = pending();
      count++;
      publish({
        status: 'running',
        transcript: [...snapshot.transcript, { id: 'human-' + count, role: 'user', content: text }],
        run: { id: 'run-' + count },
      });
      return done;
    }),
    resume: vi.fn((responses: Parameters<Session['resume']>[0], _options?: Parameters<Session['resume']>[1]) => {
      const done = pending();
      count++;
      const decision = snapshot.decision;
      if (decision?.kind !== 'native') throw new Error('No native pause');
      publish({
        status: 'running',
        run: { id: 'run-' + count },
        decision: { ...decision, attempt: { runId: 'run-' + count, responses } },
      });
      return done;
    }),
    stop: vi.fn(async () => settle?.('aborted')),
    dispose: vi.fn(async () => settle?.('aborted')),
    pause() {
      const interrupt = {
        id: 'interrupt-' + count,
        reason: 'approval',
        metadata: {
          langgraph: { raw: { kind: 'refund_approval', amount: 40, customer_id: s.card.customer, reason: s.card.reason } },
        },
      };
      publish({
        status: 'idle',
        transcript: [...snapshot.transcript, { id: 'draft-' + count, role: 'assistant', content: 'Draft ready.' }],
        decision: {
          kind: 'native',
          id: ('pause-' + count) as Parameters<Session['resume']>[0],
          sourceRunId: snapshot.run!.id,
          interrupts: [interrupt],
        },
        run: {
          id: snapshot.run!.id,
          outcome: 'paused',
          terminal: {
            type: E.RUN_FINISHED,
            threadId,
            runId: snapshot.run!.id,
            outcome: { type: 'interrupt', interrupts: [interrupt] },
          },
        },
      });
      settle?.('paused');
    },
    finish(outcome: CompleteOutcome = 'success') {
      publish({
        status: 'idle',
        decision: undefined,
        transcript: [...snapshot.transcript, { id: 'answer-' + count, role: 'assistant', content: 'Refund result.' }],
        run: { id: snapshot.run!.id, outcome, terminal: { type: E.RUN_FINISHED, threadId, runId: snapshot.run!.id } },
      });
      settle?.(outcome);
    },
  };
  return session;
}

function example() {
  const sessions: ReturnType<typeof scriptedSession>[] = [];
  const instance = createInterruptsApplication({
    sessionFactory: (id) => {
      const session = scriptedSession(id);
      sessions.push(session);
      return session as unknown as Session;
    },
  });
  async function paused() {
    const sent = instance.submit(s.request);
    sessions.at(-1)!.pause();
    await sent;
    return instance.getSnapshot().approval!;
  }
  return { app: instance, sessions, paused };
}

/** The example graph's refund_receipt(), for the post's customer. */
function receipt(customer: string, amount: number) {
  const suffix = [...customer].filter((ch) => /[A-Za-z0-9_]/.test(ch)).join('').slice(-6);
  return `Refund of $${amount.toFixed(2)} issued to \`${customer}\`. Refund ID: \`re_demo_${suffix}\`.`;
}

describe('React approvals figures scenario', () => {
  it('Figure 1: a card for a replaced pause cannot answer the new one', async () => {
    const f = example();
    const old = await f.paused();
    await f.app.newConversation();
    const fresh = await f.paused();
    // The two cards show the same refund.
    expect([fresh.customerId, fresh.amount, fresh.reason]).toEqual([old.customerId, old.amount, old.reason]);
    expect(fresh).not.toBe(old);
    expect(fresh.threadId).not.toBe(old.threadId);
    await f.app.respond(old, 'approve');
    expect(f.sessions[1].resume).not.toHaveBeenCalled();
    expect(f.app.getSnapshot().approval).toBe(fresh);
    const answered = f.app.respond(fresh, 'approve');
    f.sessions[1].finish();
    await answered;
    expect(f.sessions[1].resume).toHaveBeenCalledTimes(1);
    expect(f.sessions[1].resume.mock.calls[0][0]).toEqual([
      { interruptId: fresh.interruptId, status: 'resolved', value: JSON.parse(s.stale.sent.match(/\{.*\}/)![0]) },
    ]);
    await f.app.dispose();
  });

  it('Figure 2: each answer resumes with the payload the figure shows', async () => {
    for (const path of s.paths) {
      const f = example();
      const approval = await f.paused();
      const answered =
        path.id === 'edit' ? f.app.respond(approval, 'edit', Number(s.card.edited)) : f.app.respond(approval, path.id);
      f.sessions[0].finish();
      await answered;
      expect(f.sessions[0].resume.mock.calls[0][0], path.id).toEqual([
        { interruptId: approval.interruptId, status: 'resolved', value: JSON.parse(path.payload) },
      ]);
      expect(f.app.getSnapshot().canSubmit, path.id).toBe(true);
      await f.app.dispose();
    }
  });

  it("Figure 2: receipts are the graph's", () => {
    expect(graph).toContain('return refund_id, f"Refund of ${amount:.2f} issued{recipient}. Refund ID: `{refund_id}`."');
    expect(graph).toContain('recipient = f" to `{named}`" if named else ""');
    expect(graph).toContain('"Refund cancelled by operator. No charge issued."');
    expect(receiptTests).toContain("'Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.'");
    expect(receipt('cus_a8x2k', 47.5)).toBe('Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.');
    const [approve, edit, cancel] = s.paths;
    expect(approve.receipt).toBe(receipt(s.card.customer, 40));
    expect(edit.receipt).toBe(receipt(s.card.customer, Number(s.card.edited)));
    expect(cancel.receipt).toBe('Refund cancelled by operator. No charge issued.');
    expect(s.endings[0].transcript).toBe(approve.receipt);
  });

  it("Figure 2: uses the example card's labels and records", () => {
    expect(app).toContain(`title="${s.card.title}"`);
    for (const path of s.paths) expect(app).toContain(`label: ${path.id === 'cancel' ? '"' + path.label + '"' : "'" + path.label + "'"},`);
    expect(app).toContain(s.card.editLabel);
    expect(app).toContain("{ afterId, verdict, label: 'Issue refund' }");
    expect(s.paths.map((path) => path.record)).toEqual([
      'Approved: Issue refund',
      'Approved: Issue refund',
      'Declined: Issue refund',
    ]);
    expect(application).toContain("{ approved: true, amount: amount! }");
  });

  it('Figure 3: a dropped stream leaves the refund unconfirmed and never replays', async () => {
    const [finished, dropped] = s.endings;
    expect(createRun).toContain("outcome: result.status === 'closed' ? 'interrupted' : 'aborted',");
    for (const ending of s.endings) {
      const f = example();
      const approval = await f.paused();
      const answered = f.app.respond(approval, 'approve');
      f.sessions[0].finish(ending.outcome);
      await answered;
      const after = f.app.getSnapshot();
      expect(after.error, ending.id).toBe(ending.alert);
      expect(after.canSubmit, ending.id).toBe(ending.outcome === 'success');
      await f.app.respond(approval, 'approve');
      expect(f.sessions[0].resume, ending.id).toHaveBeenCalledTimes(1);
      await f.app.dispose();
    }
    expect(app).toContain(`'${finished.status}'`);
    expect(app).toContain(`'${dropped.status}'`);
  });

  it('the Angular example sends the same payloads', () => {
    expect(angular).toContain('this.answer({ approved: true });');
    expect(angular).toContain('this.answer({ approved: false });');
    expect(angular).toContain('this.answer({ approved: true, amount: next });');
    expect(angular).toContain("void this.agent.resume([{ interruptId: interrupt.id, status: 'resolved', value }]);");
  });

  it("copies the post's code from the examples", () => {
    const fences = [...post.matchAll(/^```\w*\n([\s\S]*?)^```$/gm)].map(([, body]) => body.replace(/\n$/, '').split('\n'));
    expect(fences).toHaveLength(3);
    const copiedFrom = (lines: readonly string[], source: string) => {
      const sourceLines = source.split('\n').map((line) => line.trim());
      let at = 0;
      for (const line of lines) {
        const found = sourceLines.indexOf(line.trim(), at);
        if (found < 0) return line;
        at = found + 1;
      }
      return true;
    };
    expect(copiedFrom(fences[0], app)).toBe(true);
    expect(copiedFrom(fences[1], application)).toBe(true);
    expect(copiedFrom(fences[2], angular)).toBe(true);
  });

  it('records the answer when it is admitted, and opens the composer only after confirmation', () => {
    // respond() records right after application.respond() admits the answer...
    const respond = app.split('function respond(')[1].split('\n  }\n')[0];
    expect(respond.indexOf('application.respond(approval, action)')).toBeLessThan(respond.indexOf('onAnswered('));
    expect(respond).toContain('// Record only a decision the application admitted.');
    // ...while the composer follows canSubmit, which waits for the resumed run.
    expect(app).toContain('const composerDisabled = !snapshot.canSubmit;');
    expect(application).toContain('confirmResume(');
    const record = post.indexOf('As soon as the application admits the answer, the card shrinks to a one-line record');
    expect(record).toBeGreaterThan(0);
    expect(post.indexOf('Only then does the composer open again.')).toBeGreaterThan(record);
  });

  it('names the pause option where the post tells readers to guard a stale card', () => {
    expect(post).toContain('`agent.resume(responses, { pause })`');
    expect(read('apps/website/content/docs/angular/ag-ui/guides/interrupts.mdx')).toContain(
      'pass `agent.resume(responses, { pause })`',
    );
    expect(read('libs/ag-ui/src/runtime/create-session.ts')).toContain('readonly pause?: string;');
    expect(post).toContain('with the `pause` option');
    expect(post).toContain("Keep the pending decision's `id` from `agent.decision()`");
    const strands = read('cockpit/runtimes/aws-strands/angular/src/app/aws-strands.component.ts');
    const observer = read('cockpit/runtimes/aws-strands/angular/src/app/meeting-session.ts');
    const policy = read('cockpit/runtimes/aws-strands/shared/approval-policy.ts');
    expect(observer).toContain('prepareDecision(');
    expect(policy).toContain('pause !== d.id');
    expect(policy).toContain('a.pause === b.pause');
    expect(policy).toContain('sameApproval(fresh, shown)');
    expect(strands).toContain('{ pause: p.pause }');
    // stale-pause.spec.ts proves the refusal against a real session.
  });

  it('frames the two-card figure as a card that outlived its pause', () => {
    expect(app).toContain('key={snapshot.approval.pause}');
    expect(post).toContain('The example only ever shows one card, keyed by its pause.');
  });

  it('starts the edit field at the drafted amount, as the card does', () => {
    expect(app).toContain('const [edited, setEdited] = useState(String(approval.amount));');
    expect(s.card.amount).toBe('$' + s.card.drafted + '.00');
    expect(Number(s.card.edited)).toBeLessThan(Number(s.card.drafted));
  });

  it('matches the post', () => {
    expect(post).toContain('C-42');
    expect(post).toContain('40 to 25');
    expect(post).toContain(`**${s.paths[2].receipt}**`);
    expect(graph).toContain('final_amount = float(edited_amount) if edited_amount is not None else amount');
    expect(post).toContain('the receipt says $25.00, not the $40.00 the card showed.');
    expect(post).toContain(`**${s.endings[1].alert}**`);
    for (const figure of ['StaleCardFigure', 'RefundPathsFigure', 'UncertainOutcomeFigure']) expect(post).toContain(`<${figure}`);
  });

  it('the figures render scenario literals rather than building words around values', () => {
    for (const file of ['StaleCardFigure.tsx', 'RefundPathsFigure.tsx', 'UncertainOutcomeFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
