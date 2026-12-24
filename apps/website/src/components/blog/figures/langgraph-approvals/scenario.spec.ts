// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ChatRow } from '../ChatRows';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: the chat library's own record wording, checked against the figure.
import { approvalRecordText } from '../../../../../../../libs/angular/chat/src/lib/compositions/chat-approval-card/approval-records';
import { replayLangGraph, settle } from '../testing/replay-langgraph';
import capture from './capture.json';
import placement from './placement.json';
import { approvalsScenario as s, type ReturnId } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-05-28-human-in-the-loop-langgraph-agents-in-angular.mdx');
const graph = read('cockpit/langgraph/interrupts/python/src/graph.py');

type Session = Awaited<ReturnType<typeof replayLangGraph>>['session'];
const rows = (session: Session): ChatRow[] =>
  session.getSnapshot().messages.map((message) => ({ role: message.role as ChatRow['role'], text: String(message.content) }));
const pending = (session: Session) => session.getSnapshot().interrupts ?? [];
const expected = (id: ReturnId) => {
  const found = s.returns.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
};
/** The page as the figure draws it. */
const page = (session: Session) => ({ rows: rows(session), card: pending(session).length === 1 });
const drawn = ({ rows, card }: { rows: readonly ChatRow[]; card: boolean }) => ({ rows, card });

describe('LangGraph approvals figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/langgraph'), 60_000);

  it('counts the refunds each placement issued', () => {
    for (const { id, refunds } of s.placements) {
      const { approve, decline } = placement.placements[id];
      expect(refunds).toEqual([approve.atEnd, decline.atEnd, placement.secondPause[id].atEnd]);
      expect(approve.nodeStarts).toBe(2);
    }
    expect(placement.placements.before.approve.atPause).toBe(1);
    expect(s.placements.filter(({ refunds }) => refunds.every((count, index) => count === s.wanted[index])).map(({ id }) => id)).toEqual(['next']);
  });

  it('shows code that puts the refund where its label says', () => {
    for (const { id, code } of s.placements) {
      const at = (test: (line: { text: string; refund?: boolean }) => boolean) => code.findIndex(test);
      const refund = at((line) => !!line.refund);
      const pause = at(({ text }) => text.includes('interrupt('));
      const next = at(({ text }) => text.startsWith('def issue'));
      expect(code.filter((line) => line.refund)).toHaveLength(1);
      if (id === 'before') expect(refund).toBeLessThan(pause);
      if (id === 'after') expect(refund).toBeGreaterThan(pause);
      expect(next).toBe(id === 'next' ? refund - 1 : -1);
    }
    // The example graph does what the figure recommends.
    expect(graph).toContain('graph.add_node("issue", issue_refund)');
  });

  it('brings the same question back after a reload with the thread ID', async () => {
    const reload = await replayLangGraph([], { threadId: capture.threadId, history: capture.reload.history });
    await reload.session.load?.();
    expect(page(reload.session)).toEqual(drawn(expected('reload')));
    expect(pending(reload.session)[0].id).toBe(capture.paused.interrupts[0].id);
    expect(capture.reload.history[0].next).toEqual(['request_approval']);
    await reload.session.dispose();
  });

  it('opens empty without the thread ID', async () => {
    const fresh = await replayLangGraph([]);
    expect(page(fresh.session)).toEqual(drawn(expected('lost')));
    await fresh.session.dispose();
  });

  it('resolves a late decline with success and shows the refund that was issued', async () => {
    const run = await replayLangGraph([capture.paused.events, capture.late.events]);
    const asked = run.session.submit(s.refund);
    await settle();
    await run.end(0);
    expect(await asked).toBe('paused');
    const answered = run.session.resume?.([
      { interruptId: pending(run.session)[0].id, status: 'resolved', value: { approved: false } },
    ]);
    await settle();
    expect(run.settings[1]).toMatchObject({ command: { resume: { approved: false } } });
    await run.end(1);
    expect(await answered).toBe('success');
    expect(capture.late.outcome).toBe('success');
    // The transcript is the session's. The card adds its own line when it's pressed.
    const { rows: shown, card } = expected('late');
    expect(page(run.session)).toEqual({ rows: shown.map(({ role, text }) => ({ role, text })), card });
    expect(shown.map(({ record }) => record).filter(Boolean)).toEqual([
      approvalRecordText({ verdict: 'declined', label: 'Issue refund' }),
    ]);
    expect(post).toContain('approveLabel="Issue refund"');
    await run.session.dispose();
  });

  it('asks again when the operator types the answer', () => {
    expect(capture.typedReply.messages.map(({ role, content }) => ({ role, text: content }))).toEqual(expected('typed').rows);
    expect(expected('typed').card).toBe(capture.typedReply.outcome === 'paused');
    expect(expected('typed').server).toContain('request_approval');
  });

  it('matches the post', () => {
    for (const text of ['<RefundPlacementFigure />', '<ReturnFigure />', `**Threadplane ${s.threadplaneVersion}**`])
      expect(post).toContain(text);
  });
});
