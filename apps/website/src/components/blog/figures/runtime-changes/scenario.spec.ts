import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AbstractAgent, EventType, type BaseEvent, type RunAgentInput } from '@ag-ui/client';
import { Observable } from 'rxjs';
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: checks the figure against the session's own transport rule; no production dependency.
import { answersNotice } from '../../../../../../../libs/ag-ui/src/runtime/interrupt-mode';
import { runtimeSwapScenario } from '../runtime-swap/scenario';
import { runtimeChangesScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-08-31-what-changes-when-the-runtime-changes.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');
const guide = read('apps/website/content/docs/choosing-an-adapter/index.mdx');
const interruptMode = read('libs/ag-ui/src/runtime/interrupt-mode.ts');
const timeline = read('libs/angular/chat/src/lib/primitives/chat-timeline/chat-timeline.component.ts');
const aguiTypeTest = read('libs/ag-ui/src/runtime/agent-session.type-test.ts');

/** Lines of `code` that don't appear in `other`, 1-based. */
const differing = (code: string, other: string) => {
  const theirs = new Set(other.split('\n'));
  return code
    .split('\n')
    .map((line, index) => (theirs.has(line) ? 0 : index + 1))
    .filter(Boolean);
};

/** A recorded runtime transcript's events, after its RUN_STARTED. */
const recorded = (name: string) =>
  read(`libs/ag-ui/fixtures/runtime-transcripts/${name}`)
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => JSON.parse(line.slice('data:'.length)) as Record<string, unknown>)
    .filter((event) => event['type'] !== 'RUN_STARTED');

/**
 * A session over a backend that pauses with the given events, then answers
 * the pause. Returns what the second run's request carried.
 */
async function pauseAndApprove(events: readonly object[], decision: unknown, interruptTransport?: 'auto') {
  const { createSession } = await import('@threadplane/ag-ui');
  const inputs: RunAgentInput[] = [];
  class Scripted extends AbstractAgent {
    run(input: RunAgentInput): ReturnType<AbstractAgent['run']> {
      inputs.push(input);
      const ids = { threadId: input.threadId, runId: input.runId };
      const body =
        inputs.length === 1
          ? events.map((event) => ('runId' in event ? { ...event, ...ids } : event))
          : [{ type: EventType.RUN_FINISHED, ...ids }];
      return new Observable<BaseEvent>((observer) => {
        observer.next({ type: EventType.RUN_STARTED, ...ids } as BaseEvent);
        for (const event of body) observer.next(event as BaseEvent);
        observer.complete();
      }) as unknown as ReturnType<AbstractAgent['run']>;
    }
  }
  const session = createSession({ ...(interruptTransport && { interruptTransport }), agent: new Scripted() });
  await session.submit({ message: 'Book Tuesday' });
  const interrupts = session.getSnapshot().interrupts ?? [];
  const [interrupt] = interrupts;
  if (interrupt) await session.resume([{ interruptId: interrupt.id, status: 'resolved', value: decision }]);
  await session.dispose();
  const second = inputs[1] as (RunAgentInput & { resume?: unknown }) | undefined;
  const props = second?.forwardedProps as { command?: unknown } | undefined;
  return { interrupts: interrupts.length, resume: second?.resume, command: props?.command };
}

/** A session over a scripted backend that pauses with a bridge-style notice. */
async function pauseWithNotice(interruptTransport?: 'auto') {
  const { createSession, FakeAgent } = await import('@threadplane/ag-ui');
  const session = createSession({
    ...(interruptTransport && { interruptTransport }),
    agent: new FakeAgent({
      delayMs: 0,
      script: [
        {
          when: 'initial',
          events: [{ type: EventType.CUSTOM, name: 'on_interrupt', value: { kind: 'approval' } } as BaseEvent],
        },
      ],
    }),
  });
  await session.submit({ message: 'Refund order 42' });
  const interrupts = session.getSnapshot().interrupts ?? [];
  await session.dispose();
  return interrupts;
}

describe('runtime-changes scenario', () => {
  it('switches the same package and options as the shared quickstart factory', () => {
    // The post inlines the factory in provideAgent. The guide now shares
    // src/session.ts between Angular and React and shows each component once.
    const factories = [...guide.matchAll(/<AdapterSetup adapter="([^"]+)">([\s\S]*?)<\/AdapterSetup>/g)];
    expect(factories).toHaveLength(s.adapters.length);
    for (const adapter of s.adapters) {
      const pkg = adapter.config.split("'")[1];
      const block = factories.find(([, name]) => `@threadplane/${name}` === pkg)?.[2];
      expect(block, pkg).toContain(`import('${pkg}')`);
      expect(block).toContain('...context,');
      const options = (code: string) =>
        [...code.matchAll(/^\s+(apiUrl|assistantId|url): /gm)].map((match) => match[1]);
      expect(options(block ?? '')).toEqual(options(adapter.config));
    }
    expect(guide).toContain('provideAgent({ createSession })');
    expect(guide).toContain('AgentProvider createSession={createSession}');
    expect(guide).toContain(s.component.slice(s.component.indexOf('export class App')));
    expect(guide).toContain(s.component.match(/template: `[^`]+`/)?.[0]);
    expect(guide.match(/template: `<chat /g)).toHaveLength(1);
  });

  it('marks exactly the lines that differ between the two factories', () => {
    const [langgraph, agui] = s.adapters;
    expect(langgraph.changed).toEqual(differing(langgraph.config, agui.config));
    expect(agui.changed).toEqual(differing(agui.config, langgraph.config));
    for (const adapter of s.adapters) {
      expect(adapter.changedLabel).toBe(`${adapter.changed.length} lines differ`);
      expect(adapter.announcement).toContain(adapter.config.split("'")[1]);
    }
  });

  it('matches the four adapter tasks in the post', () => {
    for (const { task, langgraph, agui } of s.tasks) {
      const row = `| ${task} | ${langgraph} | ${agui} |`;
      expect(post).toContain(row);
    }
  });

  it('follows the session’s transport rule', () => {
    expect(answersNotice(undefined)).toBe(false);
    expect(answersNotice('protocol')).toBe(false);
    expect(answersNotice('auto')).toBe(true);
    expect(interruptMode).toContain('A `CUSTOM on_interrupt` notice is observed and');
    expect(interruptMode).toContain("cannot be answered. This is what a session does when the option is absent.");
    expect(interruptMode).toContain("- `auto`: the protocol's outcome is answered natively.");
    const [bridge, outcome, both] = s.pause.backends;
    expect(bridge.results.protocol.resume).toBeUndefined();
    expect(bridge.results.auto.resume).toContain('command: { resume: decision }');
    for (const backend of [outcome, both]) {
      for (const transport of s.pause.transports) {
        expect(backend.results[transport.id].resume).toContain("{ interruptId, status: 'resolved', payload: decision }");
      }
    }
    expect(guide).toContain('Resolved entries carry the decision as `payload`');
    expect(guide).toContain("the protocol's outcome wins over a notice in the same run");
  });

  it('a running session leaves a bridge notice unanswered by default and answers it under auto', async () => {
    expect(await pauseWithNotice()).toEqual([]);
    expect(await pauseWithNotice('auto')).toHaveLength(1);
  });

  it('a running session answers each recorded outcome pause natively, under either transport', async () => {
    const decision = { approved: true };
    const [, outcomeRow, bothRow] = s.pause.backends;
    const recordings = [
      { row: outcomeRow, fixture: 'strands-interrupt.sse' },
      { row: outcomeRow, fixture: 'maf-hitl-interrupt.sse' },
      { row: bothRow, fixture: 'mastra-interrupt.sse' },
    ];
    for (const { row, fixture } of recordings) {
      const events = recorded(fixture);
      const finished = events.at(-1) as { outcome?: { interrupts?: { id: string }[] } };
      const ids = (finished.outcome?.interrupts ?? []).map(({ id }) => id);
      expect(ids.length, fixture).toBeGreaterThan(0);
      for (const transport of s.pause.transports) {
        const label = `${fixture} under ${transport.id}`;
        const result = await pauseAndApprove(events, decision, transport.id === 'auto' ? 'auto' : undefined);
        expect(result.interrupts, label).toBe(ids.length);
        expect(result.resume, label).toEqual(ids.map((interruptId) => ({ interruptId, status: 'resolved', payload: decision })));
        expect(result.command, label).toBeUndefined();
        expect(row.results[transport.id].resume, label).toContain("{ interruptId, status: 'resolved', payload: decision }");
      }
    }
  });

  it("names each backend's pause the way the runtime-swap transcripts recorded it", () => {
    const [strands, maf, mastra] = runtimeSwapScenario.runtimes;
    const [bridge, outcome, both] = s.pause.backends;
    expect(bridge.sends).toBe('CUSTOM on_interrupt');
    expect(outcome.sends).toBe(strands.signal);
    expect(outcome.sends).toBe(maf.signal);
    expect(outcome.label).toBe(`${strands.name} or ${maf.name}`);
    expect(both.label).toBe(mastra.name);
    expect(both.sends).toBe(mastra.signal);
  });

  it("the bridge approvals example is the shared AG-UI config plus one line", () => {
    const shared = read(`${s.sharedConfig[0]}/src/app/app.config.ts`).split('\n');
    const bridge = read('cockpit/ag-ui/interrupts/angular/src/app/app.config.ts').split('\n');
    const added = bridge.filter((line) => !shared.includes(line)).map((line) => line.trim());
    expect(added).toEqual([s.bridgeLine]);
    expect(bridge.length).toBe(shared.length + 1);
    expect(post).toContain(s.bridgeLine);
  });

  it('an AG-UI session has no checkpoints, so the timeline has nothing to show', () => {
    expect(aguiTypeTest).toContain('AG-UI has no checkpoint, so the snapshot type carries the core field unset.');
    expect(timeline).toContain('readonly agent = input.required<Agent>();');
    expect(timeline).toContain('this.agent().checkpoints() ?? []');
  });

  it('matches the post', () => {
    expect(post).toContain('<SessionSwapFigure />');
    expect(post).toContain('<PauseTransportFigure />');
    expect(post).toContain("`'protocol'`");
    expect(post).toContain("`'auto'`");
    expect(post).toContain('`<chat-timeline>`');
    for (const label of s.pause.backends.slice(1).flatMap((backend) => backend.label.split(' or '))) {
      expect(post).toContain(label);
    }
  });

  it('spells composed copy as whole literals', () => {
    for (const file of ['SessionSwapFigure.tsx', 'PauseTransportFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, text]) => text)
        .filter((text) => text.includes('${') && /[A-Za-z]/.test(text.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
