// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AbstractAgent, type BaseEvent, type RunAgentInput } from '@ag-ui/client';
import { Observable, type Subscriber } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { productionScenario as s, type Failure, type RunStep } from './scenario';

// A website spec may not import a lazy-loaded library statically.
const { createSession } = await import('@threadplane/ag-ui');

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-08-09-agentic-ui-in-angular-production-patterns.mdx');

/** An AG-UI agent whose runs are streams the test writes to. */
class ScriptedAgent extends AbstractAgent {
  readonly runs: { input: RunAgentInput; subscriber: Subscriber<BaseEvent> }[] = [];
  run(input: RunAgentInput): ReturnType<AbstractAgent['run']> {
    return new Observable<BaseEvent>((subscriber) => {
      this.runs.push({ input, subscriber });
    }) as unknown as ReturnType<AbstractAgent['run']>;
  }
  emit(...events: object[]) {
    for (const event of events) this.runs[0].subscriber.next(event as BaseEvent);
  }
  ids() {
    const { threadId, runId } = this.runs[0].input;
    return { threadId, runId };
  }
}

type Snapshot = ReturnType<ReturnType<typeof createSession>['getSnapshot']>;

/** A snapshot as Figure 1 writes it. */
function describeSnapshot(snapshot: Snapshot): Omit<RunStep, 'id' | 'event' | 'screen'> {
  const calls = snapshot.toolCalls.map((call) => `${call.name} · ${call.status}`).join(', ');
  const streaming = snapshot.streamingToolCalls?.length ?? 0;
  const interrupts = snapshot.interrupts?.length ?? 0;
  return {
    status: snapshot.status as RunStep['status'],
    messages: snapshot.messages.map((message) => message.role).join(', '),
    toolCalls: calls || (streaming ? 'none yet (streaming)' : 'none'),
    interrupts: interrupts
      ? `${interrupts}${snapshot.inputBlocked?.reason === 'decision' ? ' · input blocked for a decision' : ''}`
      : 'none',
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('production patterns post: Figure 1', () => {
  it('shows what the real AG-UI session holds after each event', async () => {
    const agent = new ScriptedAgent();
    // The example's own setting: it answers the bridge's CUSTOM on_interrupt.
    const session = createSession({ agent, interruptTransport: 'auto' });
    const done = session.submit(s.prompt);
    await vi.waitFor(() => expect(agent.runs).toHaveLength(1));
    const ids = agent.ids();
    const events: Record<string, object | undefined> = {
      submit: undefined,
      started: { type: 'RUN_STARTED', ...ids },
      'tool-start': { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: s.toolName },
      'tool-args': { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: JSON.stringify({ reason: s.reason }) },
      'tool-end': { type: 'TOOL_CALL_END', toolCallId: 'call-1' },
      interrupt: {
        type: 'CUSTOM',
        name: 'on_interrupt',
        value: JSON.stringify({ type: 'approval_request', reason: s.reason }),
      },
      finished: { type: 'RUN_FINISHED', ...ids },
    };
    const seen = [];
    for (const step of s.steps) {
      const event = events[step.id];
      if (event) agent.emit(event);
      await settle();
      seen.push({ id: step.id, ...describeSnapshot(session.getSnapshot()) });
    }
    expect(seen).toEqual(s.steps.map(({ id, status, messages, toolCalls, interrupts }) => ({ id, status, messages, toolCalls, interrupts })));
    expect(await done).toBe(s.outcome);
    expect(session.getSnapshot().interrupts?.[0]?.value).toEqual({ type: 'approval_request', reason: s.reason });
    await session.dispose();
  });

  it("uses the example's prompt, tool and recorded reason", () => {
    const fixture = JSON.parse(read('examples/ag-ui/angular/e2e/fixtures/interrupt-approval.json'));
    const [entry] = fixture.fixtures;
    expect(entry.match.userMessage).toBe(s.prompt);
    expect(entry.response.toolCalls[0]).toEqual({ name: s.toolName, arguments: { reason: s.reason } });
    const graph = read('examples/ag-ui/python/src/graph.py');
    expect(graph).toContain(`def ${s.toolName}(reason: str) -> str:`);
    expect(graph).toContain('interrupt({"type": "approval_request", "reason": reason})');
    expect(read('examples/ag-ui/angular/src/app/app.config.ts')).toContain("interruptTransport: 'auto'");
    expect(s.steps.find((step) => step.id === 'tool-args')?.event).toContain(s.reason.slice(0, 28));
  });
});

describe('production patterns post: Figure 2', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function scripted(script: (agent: ScriptedAgent, session: ReturnType<typeof createSession>) => Promise<void> | void) {
    const agent = new ScriptedAgent();
    const session = createSession({ agent });
    const done = session.submit(s.prompt);
    await vi.waitFor(() => expect(agent.runs).toHaveLength(1));
    await script(agent, session);
    return { outcome: await done, snapshot: session.getSnapshot() };
  }

  async function overHttp(response: () => Promise<Response>) {
    vi.stubGlobal('fetch', vi.fn(response));
    const session = createSession({ url: 'http://localhost:8000/agent' });
    const outcome = await session.submit(s.prompt);
    return { outcome, snapshot: session.getSnapshot() };
  }

  const partialReply = (agent: ScriptedAgent) =>
    agent.emit(
      { type: 'RUN_STARTED', ...agent.ids() },
      { type: 'TEXT_MESSAGE_START', messageId: 'a1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: s.partial },
    );

  const runs: Record<Failure['id'], () => Promise<{ outcome: string; snapshot: Snapshot }>> = {
    'run-error': () =>
      scripted((agent) => agent.emit({ type: 'RUN_STARTED', ...agent.ids() }, { type: 'RUN_ERROR', message: s.failures[0].message })),
    'dropped-early': () => scripted((agent) => agent.runs[0].subscriber.complete()),
    'dropped-mid': () =>
      scripted((agent) => {
        partialReply(agent);
        agent.runs[0].subscriber.complete();
      }),
    auth: () => overHttp(async () => new Response('no', { status: 401 })),
    'server-500': () => overHttp(async () => new Response('no', { status: 500 })),
    unreachable: () =>
      overHttp(async () => {
        throw new TypeError('Failed to fetch');
      }),
    stop: () =>
      scripted(async (agent, session) => {
        partialReply(agent);
        await session.stop();
      }),
  };

  it.each(s.failures.map((failure) => [failure.id, failure] as const))('%s matches the real session', async (_, failure) => {
    const { outcome, snapshot } = await runs[failure.id]();
    expect(outcome).toBe(failure.outcome);
    const error = snapshot.error;
    expect(error?.kind ?? null).toBe(failure.kind);
    expect(error?.message ?? null).toBe(failure.message);
    expect(error?.detail ?? null).toBe(failure.detail);
    expect(error?.retryable ?? null).toBe(failure.retryable);
    expect(error?.recovery ?? null).toBe(failure.recovery);
    expect(snapshot.status).toBe(failure.kind === null ? 'idle' : 'error');
    const partial = snapshot.messages.some((message) => message.role === 'assistant' && message.content === s.partial);
    expect(partial).toBe(failure.kept.includes('partial reply'));
    // <chat-error> offers Check status for recovery 'check', Retry for a retryable error, else nothing.
    expect(failure.offer.includes('Retry response')).toBe(error?.retryable === true && error.recovery !== 'check');
  });

  it("names the button <chat-error> renders", () => {
    const chatError = read('libs/angular/chat/src/lib/primitives/chat-error/chat-error.component.ts');
    expect(chatError).toContain('(click)="retry()">Retry response</button>');
    expect(chatError).toContain("@if (err.recovery === 'check')");
  });
});

describe('production patterns post: the text', () => {
  it('states the outcome and error kinds the figures show', () => {
    expect(post).toContain("resolves with `'paused'`");
    expect(post).toContain("`'connection'`, `'auth'`, `'server'`, `'interrupted'` and `'aborted'`");
    const kinds = read('libs/core/src/contracts/error.ts');
    for (const kind of ['connection', 'auth', 'server', 'interrupted', 'aborted']) expect(kinds).toContain(`'${kind}'`);
    expect(read('libs/core/src/contracts/agent-snapshot.ts')).toContain("export type AgentStatus = 'idle' | 'running' | 'error';");
  });

  it('uses the Angular APIs as they exist today', () => {
    expect(read('libs/angular/chat/src/lib/primitives/chat-tool-calls/chat-tool-call-template.directive.ts')).toContain("'[chatToolCallTemplate]'");
    const views = read('libs/angular/render/registry/src/views.ts');
    expect(views).toContain('export function withViews');
    expect(views).toContain('export function overrideViews');
    expect(post).not.toMatch(/agent\.interrupt\(\)|isLoading|SubagentTracker/);
  });
});
