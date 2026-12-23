// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: the chat library's own record wording, checked against the figure.
import { approvalRecordText } from '../../../../../../../libs/angular/chat/src/lib/compositions/chat-approval-card/approval-records';
import { replayAgUi, settle, type AgUiRequest } from '../testing/replay-ag-ui';
import capture from './capture.json';
import { agUiApprovalsScenario as s, type AnswerId, type EndpointId, type PressId } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const post = readFileSync(
  join(repo, 'apps/website/content/blog/2026-06-04-human-in-the-loop-ag-ui-agents-in-angular.mdx'),
  'utf8',
);
const ENDPOINTS: readonly EndpointId[] = ['bridge', 'native'];
const wire = (id: EndpointId) => s.wires[ENDPOINTS.indexOf(id)];

type Replay = Awaited<ReturnType<typeof replayAgUi>>;

/** A page whose agent has drafted the refund and paused. */
async function pausedAt(endpoint: EndpointId, answer: AnswerId): Promise<Replay> {
  const turns = capture[endpoint][answer];
  const run = await replayAgUi([turns.pause, turns.resume], endpoint === 'bridge' ? { interruptTransport: 'auto' } : {});
  const asked = run.session.submit(s.refund);
  await settle();
  await run.end(0);
  expect(await asked).toBe('paused');
  return run;
}

/** The part of a resume request that carries the answer. */
function carried({ forwardedProps, resume }: AgUiRequest, endpoint: EndpointId) {
  return endpoint === 'bridge' ? { forwardedProps } : { resume };
}
const withoutIds = (value: unknown) =>
  JSON.parse(JSON.stringify(value, (key, item) => (key === 'interruptId' ? '…' : item)));

/** Every value shown is the recorded one, and a missing key has an ellipsis. */
function matches(shown: unknown, recorded: unknown): void {
  if (shown === '…') return;
  if (typeof shown !== 'object' || shown === null) return void expect(shown).toEqual(recorded);
  const { '…': more, ...fields } = shown as Record<string, unknown>;
  const source = recorded as Record<string, unknown>;
  const keys = Object.keys(fields);
  if (more === undefined) expect(keys).toEqual(Object.keys(source));
  else expect(Object.keys(source).length).toBeGreaterThan(keys.length);
  for (const key of keys) matches(fields[key], source[key]);
}

interface RefundPage {
  onAction(action: 'approve' | 'edit' | 'cancel'): void;
  save(amount: number): void;
  draft(): { amount: number; customer_id: string } | undefined;
  editing(): boolean;
}

/** The post's own component class, given this session as its injected agent. */
function refundPage(session: Replay['session']): RefundPage {
  const source = [...post.matchAll(/```ts\n([\s\S]*?)\n```/g)].map(([, code]) => code).find((code) => code.includes('class RefundComponent'));
  if (!source) throw new Error('The post shows no RefundComponent');
  const body = source.replace(/^import [\s\S]*?;\n/gm, '').replace(/@Component\(\{[\s\S]*?\n\}\)\n/, '').replaceAll('export ', '');
  const js = ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const agent = {
    interrupts: () => session.getSnapshot().interrupts,
    resume: (answers: Parameters<NonNullable<typeof session.resume>>[0]) => session.resume?.(answers),
  };
  const signal = <T>(value: T) => Object.assign(() => value, { set: (next: T) => void (value = next) });
  const computed = <T>(read: () => T) => read;
  // The amount field needs a page, so its lookup and the effect that focuses it do nothing here.
  const none = () => () => undefined;
  const names = ['injectAgent', 'signal', 'computed', 'viewChild', 'effect'];
  return new Function(...names, `${js}\nreturn new RefundComponent();`)(() => agent, signal, computed, none, none);
}

const PRESS: Record<Exclude<PressId, 'typed' | 'again'>, (page: RefundPage) => void> = {
  approve: (page) => page.onAction('approve'),
  edit: (page) => page.onAction('edit'),
  save: (page) => page.save(40),
  decline: (page) => page.onAction('cancel'),
};

describe('AG-UI approvals figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/ag-ui'), 60_000);

  it.each(ENDPOINTS)('shows how %s announces the pause, with an ellipsis for everything left out', (endpoint) => {
    const type = endpoint === 'bridge' ? 'CUSTOM' : 'RUN_FINISHED';
    const event = capture[endpoint].approve.pause.events.findLast((item) => item.type === type) as Record<string, unknown>;
    // The figure's own comment says thread and run IDs are left out.
    const { threadId, runId, ...recorded } = event;
    expect([typeof threadId, typeof runId]).toEqual(Array(2).fill(endpoint === 'bridge' ? 'undefined' : 'string'));
    const parse = (text: string) => JSON.parse(text.replace(/, …( ?\})/g, ', "…": 0$1'));
    // The bridge's draft is JSON inside a string, so its ellipsis is read separately.
    const { pause } = wire(endpoint);
    const shown = endpoint === 'bridge' ? JSON.parse(pause) : parse(pause);
    if (endpoint === 'bridge') {
      shown.value = parse(shown.value);
      recorded.value = JSON.parse(String(recorded.value));
    }
    matches(shown, recorded);
  });

  it.each(ENDPOINTS.flatMap((endpoint) => s.answers.map(({ id }) => [endpoint, id] as const)))(
    '%s carries the %s answer as shown, and the server replies with the receipt',
    async (endpoint, answer) => {
      const run = await pausedAt(endpoint, answer);
      const page = refundPage(run.session);
      expect(page.draft()).toMatchObject({ amount: 47.5, customer_id: 'cus_a8x2k' });
      if (answer === 'edit') PRESS.edit(page);
      PRESS[answer === 'edit' ? 'save' : answer](page);
      await settle();
      expect(withoutIds(carried(run.requests[1], endpoint))).toEqual(JSON.parse(wire(endpoint).answers[answer]));
      await run.end(1);
      expect(run.session.getSnapshot().messages.at(-1)?.content).toBe(s.receipts[answer]);
      expect(capture[endpoint][answer].receipt).toBe(s.receipts[answer]);
      await run.session.dispose();
    },
  );

  it.each(ENDPOINTS)('%s hears each press the way the log says', async (endpoint) => {
    for (const [press, answer] of [['approve', 'approve'], ['save', 'edit'], ['decline', 'decline']] as const) {
      const run = await pausedAt(endpoint, answer);
      const page = refundPage(run.session);

      expect(await run.session.submit('Yes, go ahead')).toBe('error');
      expect(run.requests).toHaveLength(1);
      expect(s.presses.typed.sent).toBeNull();

      if (press === 'save') {
        PRESS.edit(page);
        expect(page.editing()).toBe(true);
        await settle();
        expect(run.requests).toHaveLength(1);
        expect(s.presses.edit.sent).toBeNull();
      }

      PRESS[press](page);
      // A second press in the same instant, and one after the run ends.
      PRESS.approve(page);
      await settle();
      expect(run.requests).toHaveLength(2);
      const [sent] = JSON.stringify(carried(run.requests[1], endpoint)).match(/\{"approved":[^}]*\}/) ?? [];
      expect(JSON.parse(sent ?? '')).toEqual(JSON.parse(s.presses[press].sent));
      await run.end(1);
      PRESS.decline(page);
      await settle();
      expect(run.requests).toHaveLength(2);
      expect(s.presses.again.sent).toBeNull();
      await run.session.dispose();
    }
  });

  it('shows the line the card leaves, which names the button and not the result', () => {
    const label = 'Issue refund';
    expect(post).toContain(`approveLabel="${label}"`);
    expect(s.presses.approve.record).toBe(approvalRecordText({ verdict: 'approved', label }));
    expect(s.presses.decline.record).toBe(approvalRecordText({ verdict: 'declined', label }));
  });

  it('offers no Issue refund button while the amount is being edited', () => {
    const [, editing, , card] = post.match(/@if \(editing\(\)\) \{([\s\S]*?)\} (@else) \{([\s\S]*?)<\/chat-approval-card>/) ?? [];
    expect(editing).toContain('(submit)="save(');
    expect(editing).not.toContain('chat-approval-card');
    expect(card).toContain('<chat-approval-card');
    expect(s.card.editing).toBe('Refund cus_a8x2k: $40.00');
    expect(editing).toContain('Refund {{ refund.customer_id }}');
  });

  it('serves both endpoints with the example’s own code', () => {
    const server = readFileSync(join(repo, 'cockpit/ag-ui/interrupts/python/src/server.py'), 'utf8');
    const shown = post.match(/```python\n(from fastapi[\s\S]*?)\n```/)?.[1].split('\n').filter(Boolean) ?? [];
    expect(shown.length).toBeGreaterThan(8);
    for (const line of shown) expect(server).toContain(line);
  });

  it('ignores a saved amount that is not a positive number', async () => {
    const run = await pausedAt('bridge', 'edit');
    const page = refundPage(run.session);
    for (const amount of [Number.NaN, 0, -5]) page.save(amount);
    await settle();
    expect(run.requests).toHaveLength(1);
    await run.session.dispose();
  });

  it('matches the post', () => {
    for (const text of ['<TwoWiresFigure />', '<AnswerOnceFigure />', `**Threadplane ${s.threadplaneVersion}**`])
      expect(post).toContain(text);
  });
});
