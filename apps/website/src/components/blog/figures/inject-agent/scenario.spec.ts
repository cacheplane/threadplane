import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it } from 'vitest';
import type { AgentSession, CompleteOutcome } from '@threadplane/core';
import { createFakeAgentSession, type FakeAgentSession } from '@threadplane/core/testing';
import { AgentLifecycleRegistry, injectAgent, provideAgent, type Agent } from '@threadplane/angular';
import { injectAgentScenario as s, type ThreadStep, type TurnStep } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const server = read('examples/strands/server.py');
const approval = read('examples/strands/src/approval.ts');
const post = read('apps/website/content/blog/2026-08-26-what-inject-agent-returns.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** Reads a promise's progress without awaiting it. */
function track(name: string, promise: Promise<CompleteOutcome>) {
  let state = `${name}() pending`;
  promise.then((outcome) => (state = `${name}() resolved '${outcome}'`));
  return () => state;
}

function readTurn(agent: Agent, promise: () => string) {
  return {
    status: agent.status(),
    messages: agent.messages().map(({ role, content }) => ({ role, content })),
    toolCalls: agent.toolCalls().map(({ name, args, status }) => ({ name, args, status })),
    interrupts: (agent.interrupts() ?? []).map(({ id, reason }) => ({ id, reason })),
    promise: promise(),
  };
}
const expectedTurn = ({ status, messages, toolCalls, interrupts, promise }: TurnStep) => ({
  status,
  messages,
  toolCalls,
  interrupts,
  promise,
});

function readThread(agent: Agent) {
  return {
    threadId: agent.threadId(),
    isThreadLoading: agent.isThreadLoading(),
    sessionEpoch: agent.sessionEpoch(),
    messages: agent.messages().map(({ role, content }) => ({ role, content })),
  };
}
const expectedThread = ({ threadId, isThreadLoading, sessionEpoch, messages }: ThreadStep) => ({
  threadId,
  isThreadLoading,
  sessionEpoch,
  messages,
});

/**
 * A backend for the Strands booking: the first session for `thread-a` runs the
 * scripted turn, `null` is a new empty thread, and returning to `thread-a`
 * reads its saved history through `load`.
 */
function strandsBackend() {
  const { request, slot, tool, reason, reply, toolCallId, interruptId } = s.example;
  const turn = { run: deferred<CompleteOutcome>(), resumed: deferred<CompleteOutcome>() };
  const history = deferred<void>();
  let first: FakeAgentSession | undefined;
  let opened = 0;

  function createSession(context: { threadId: string | null }): Promise<AgentSession> {
    opened++;
    if (context.threadId === 'thread-a' && !first) {
      first = createFakeAgentSession({
        onSubmit: (_input, fake) => {
          fake.setStatus('running');
          return turn.run.promise;
        },
        onResume: (_answers, fake) => {
          fake.setStatus('running');
          return turn.resumed.promise;
        },
      });
      return Promise.resolve(first.session);
    }
    const fake = createFakeAgentSession();
    const session = fake.session as AgentSession & { load?: () => Promise<void> };
    if (context.threadId === 'thread-a')
      Object.assign(session, {
        load: async () => {
          await history.promise;
          fake.push({ role: 'user', content: request });
          fake.push({ role: 'assistant', content: reply });
        },
      });
    return Promise.resolve(session);
  }

  const fake = () => first as FakeAgentSession;
  const steps = {
    callTool() {
      fake().setToolCalls([{ id: toolCallId, name: tool, args: { slot }, status: 'running' }]);
    },
    pause() {
      fake().set({ status: 'idle', interrupts: [{ id: interruptId, reason }] });
      turn.run.resolve('paused');
    },
    finish() {
      fake().setToolCalls([
        { id: toolCallId, name: tool, args: { slot }, status: 'complete', result: { slot, status: 'booked' } },
      ]);
      fake().push({ role: 'assistant', content: reply });
      fake().setStatus('idle');
      turn.resumed.resolve('success');
    },
    loadHistory: () => history.resolve(),
  };
  return { createSession, steps, opened: () => opened };
}

function inject(createSession: (context: { threadId: string | null }) => Promise<AgentSession>) {
  const injector = Injector.create({
    providers: [AgentLifecycleRegistry, provideAgent({ threadId: 'thread-a', createSession })],
  });
  return runInInjectionContext(injector, () => injectAgent());
}

describe('injectAgent() figures scenario', () => {
  it("matches the Strands example's booking", () => {
    const { request, slot, tool, reason, reply } = s.example;
    expect(approval).toContain(`await session.submit('${request}');`);
    expect(approval).toContain("status: 'resolved',");
    expect(approval).toContain('value: { approved, decisionId: p.decisionId },');
    expect(approval).toContain(`i.reason !== '${reason}'`);
    expect(server).toContain(`"toolUse": {"toolUseId": str(uuid4()), "name": "${tool}"}`);
    expect(server).toContain(`json.dumps({"slot": "${slot}"})`);
    expect(server).toContain(`tool_context.interrupt(\n        "${reason}"`);
    expect(server).toContain(`{"text": "${reply}"}`);
    expect(server).toContain('status = ("unavailable" if taken else "booked") if approved else "declined"');
  });

  it('reads each step of the turn from the real agent', async () => {
    const backend = strandsBackend();
    const agent = inject(backend.createSession);
    const [before, submitted, called, paused, resumed, finished] = s.turn;

    expect(readTurn(agent, () => before.promise)).toEqual(expectedTurn(before));
    await flush();
    expect(readTurn(agent, () => before.promise)).toEqual(expectedTurn(before));

    const submit = track('submit', agent.submit(s.example.request));
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(submitted));

    backend.steps.callTool();
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(called));

    backend.steps.pause();
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(paused));
    expect(typeof agent.resume).toBe('function');

    const resume = track(
      'resume',
      (agent.resume as NonNullable<Agent['resume']>)([
        { interruptId: s.example.interruptId, status: 'resolved', value: { approved: true, decisionId: s.example.toolCallId } },
      ]),
    );
    await flush();
    expect(readTurn(agent, resume)).toEqual(expectedTurn(resumed));

    backend.steps.finish();
    await flush();
    expect(readTurn(agent, resume)).toEqual(expectedTurn(finished));
  });

  it('reads each step of a thread switch from the same agent', async () => {
    const backend = strandsBackend();
    const agent = inject(backend.createSession);
    const messages = agent.messages;
    await flush();
    const submit = agent.submit(s.example.request);
    await flush();
    backend.steps.callTool();
    backend.steps.pause();
    await submit;
    const resume = agent.resume?.([
      { interruptId: s.example.interruptId, status: 'resolved', value: { approved: true, decisionId: s.example.toolCallId } },
    ]);
    await flush();
    backend.steps.finish();
    expect(await resume).toBe('success');

    const [booked, empty, loading, loaded] = s.threads;
    expect(readThread(agent)).toEqual(expectedThread(booked));

    agent.switchThread(null);
    await flush();
    expect(readThread(agent)).toEqual(expectedThread(empty));

    agent.switchThread('thread-a');
    await flush();
    expect(readThread(agent)).toEqual(expectedThread(loading));

    backend.steps.loadHistory();
    await flush();
    expect(readThread(agent)).toEqual(expectedThread(loaded));

    // One agent and the same signals throughout; three sessions underneath.
    expect(agent.messages).toBe(messages);
    expect(backend.opened()).toBe(3);
  });

  it('spells each label the way the figure shows it', () => {
    const { request, interruptId, toolCallId } = s.example;
    expect(s.turn[1].label).toBe(`agent.submit('${request}')`);
    expect(s.turn[4].label).toBe(
      `agent.resume([{ interruptId: '${interruptId}', status: 'resolved', value: { approved: true, decisionId: '${toolCallId}' } }])`,
    );
    expect(s.turn[s.turnInitial].interrupts).toHaveLength(1);
    expect(s.threads[s.threadsInitial].isThreadLoading).toBe(true);
  });

  it('matches the post', () => {
    expect(post).toContain('`injectAgent()`');
    expect(post).toContain(s.example.request);
    expect(post).toContain("'paused'");
    expect(post).toContain('useAgent()');
  });
});
