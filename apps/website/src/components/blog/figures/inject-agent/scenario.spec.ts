import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injector, computed, runInInjectionContext } from '@angular/core';
import { describe, expect, it } from 'vitest';
import type { AgentSession, CompleteOutcome, Message } from '@threadplane/core';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  AgentLifecycleRegistry,
  injectAgent,
  provideAgent,
  type Agent,
} from '@threadplane/angular';
import {
  injectAgentScenario as s,
  type ThreadStep,
  type TurnStep,
} from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const server = read('examples/strands/server.py');
const approval = read('examples/strands/src/approval.ts');
const post = read(
  'apps/website/content/blog/2026-08-26-what-inject-agent-returns.mdx'
)
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
/** Lets the SSE reader and the agent's signals catch up. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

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
    toolCalls: agent
      .toolCalls()
      .map(({ name, args, status }) => ({ name, args, status })),
    interrupts: (agent.interrupts() ?? []).map(({ id, reason }) => ({
      id,
      reason,
    })),
    promise: promise(),
  };
}
const expectedTurn = ({
  status,
  messages,
  toolCalls,
  interrupts,
  promise,
}: TurnStep) => ({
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
const expectedThread = ({
  threadId,
  isThreadLoading,
  sessionEpoch,
  messages,
}: ThreadStep) => ({
  threadId,
  isThreadLoading,
  sessionEpoch,
  messages,
});

/** An event stream the test writes to by hand, in the AG-UI SSE wire format. */
function eventStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (value) => (controller = value),
  });
  return {
    response: new Response(body, {
      headers: { 'content-type': 'text/event-stream' },
    }),
    emit: (event: object) =>
      controller.enqueue(
        new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)
      ),
    end: () => controller.close(),
  };
}

/**
 * The Strands booking, sent as AG-UI events to a real `@threadplane/ag-ui`
 * session: the model calls `reserve`, the run finishes with an interrupt, and
 * the resumed run returns the tool result and the reply. The session, not the
 * test, decides every status the agent reads.
 */
async function strandsSession() {
  const { createSession } = await import('@threadplane/ag-ui');
  const { tool, slot, reason, reply, result, toolCallId, interruptId } =
    s.example;
  const runs: {
    input: { threadId: string; runId: string };
    stream: ReturnType<typeof eventStream>;
  }[] = [];
  const session = createSession({
    url: 'https://strands.invalid/agent',
    threadId: 'thread-a',
    fetch: async (_url, init) => {
      const input = JSON.parse(String(init?.body)) as {
        threadId: string;
        runId: string;
      };
      const stream = eventStream();
      runs.push({ input, stream });
      stream.emit({
        type: 'RUN_STARTED',
        threadId: input.threadId,
        runId: input.runId,
      });
      return stream.response;
    },
  });
  const run = (index: number) => {
    const current = runs[index];
    if (!current) throw new Error(`Run ${index} has not started.`);
    return current;
  };
  const finish = (index: number, outcome?: object) => {
    const { input, stream } = run(index);
    stream.emit({
      type: 'RUN_FINISHED',
      threadId: input.threadId,
      runId: input.runId,
      ...(outcome && { outcome }),
    });
    stream.end();
  };
  const steps = {
    callTool() {
      const { stream } = run(0);
      stream.emit({ type: 'TOOL_CALL_START', toolCallId, toolCallName: tool });
      stream.emit({
        type: 'TOOL_CALL_ARGS',
        toolCallId,
        delta: JSON.stringify({ slot }),
      });
      stream.emit({ type: 'TOOL_CALL_END', toolCallId });
    },
    pause() {
      finish(0, {
        type: 'interrupt',
        interrupts: [
          {
            id: interruptId,
            reason,
            metadata: { reason: { slot, decisionId: toolCallId } },
          },
        ],
      });
    },
    finish() {
      const { stream } = run(1);
      stream.emit({
        type: 'TOOL_CALL_RESULT',
        messageId: 'r1',
        toolCallId,
        content: JSON.stringify(result),
      });
      stream.emit({
        type: 'TEXT_MESSAGE_START',
        messageId: 'a2',
        role: 'assistant',
      });
      stream.emit({
        type: 'TEXT_MESSAGE_CONTENT',
        messageId: 'a2',
        delta: reply,
      });
      stream.emit({ type: 'TEXT_MESSAGE_END', messageId: 'a2' });
      finish(1);
    },
  };
  return { session: session as AgentSession, steps, runs: () => runs.length };
}

/**
 * Sessions for the thread switch: `thread-a` starts on the real AG-UI session,
 * `null` is a new empty thread, and returning to `thread-a` reads back the
 * messages the first session ended with through `load`.
 */
function threadBackend(first: AgentSession) {
  const history = deferred<void>();
  let saved: readonly Message[] = [];
  let opened = 0;
  function createSession(context: {
    threadId: string | null;
  }): Promise<AgentSession> {
    opened++;
    if (opened === 1) return Promise.resolve(first);
    const fake = createFakeAgentSession();
    const session = fake.session as AgentSession & {
      load?: () => Promise<void>;
    };
    if (context.threadId === 'thread-a')
      Object.assign(session, {
        load: async () => {
          await history.promise;
          for (const message of saved) fake.push(message);
        },
      });
    return Promise.resolve(session);
  }
  return {
    createSession,
    save: (messages: readonly Message[]) => (saved = messages),
    loadHistory: () => history.resolve(),
    opened: () => opened,
  };
}

function inject(
  createSession: (context: { threadId: string | null }) => Promise<AgentSession>
) {
  const injector = Injector.create({
    providers: [
      AgentLifecycleRegistry,
      provideAgent({ threadId: 'thread-a', createSession }),
    ],
  });
  return runInInjectionContext(injector, () => injectAgent());
}

describe('injectAgent() figures scenario', () => {
  it("matches the Strands example's booking", () => {
    const { request, slot, tool, reason, reply } = s.example;
    expect(approval).toContain("i.reason !== 'reserve'");
    expect(approval).toContain("reason['decisionId'] !== call.id");
    expect(approval).toContain(`await session.submit('${request}');`);
    expect(approval).toContain("status: 'resolved',");
    expect(approval).toContain(
      'value: { approved, decisionId: p.decisionId },'
    );
    expect(approval).toContain(`i.reason !== '${reason}'`);
    expect(server).toContain(
      `"calendar", ScriptedModel("${tool}", {"slot": "${slot}"}), ${tool}`
    );
    expect(server).toContain(
      '"toolUse": {"toolUseId": str(uuid4()), "name": self.name}'
    );
    expect(server).toContain('json.dumps(self.arguments)');
    expect(server).toContain(`tool_context.interrupt(\n        "${reason}"`);
    expect(server).toContain(`{"text": "${reply}"}`);
    expect(server).toContain(
      'status = ("unavailable" if taken else "booked") if approved else "declined"'
    );
    // The figure's tool result keeps two of the fields decide() returns.
    expect(Object.keys(s.example.result)).toEqual(['slot', 'status']);
    expect(server).toMatch(/return dict\([\s\S]*slot=slot,\s*status=status,/);
    expect(s.example.result.status).toBe('booked');
  });

  it('reads each step of the turn from the real agent over an AG-UI session', async () => {
    const strands = await strandsSession();
    const agent = inject(() => Promise.resolve(strands.session));
    const [before, submitted, called, paused, resumed, finished] = s.turn;

    expect(readTurn(agent, () => before.promise)).toEqual(expectedTurn(before));
    await flush();
    expect(readTurn(agent, () => before.promise)).toEqual(expectedTurn(before));

    const submit = track('submit', agent.submit(s.example.request));
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(submitted));

    strands.steps.callTool();
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(called));

    strands.steps.pause();
    await flush();
    expect(readTurn(agent, submit)).toEqual(expectedTurn(paused));
    expect(typeof agent.resume).toBe('function');

    const resume = track(
      'resume',
      (agent.resume as NonNullable<Agent['resume']>)([
        {
          interruptId: s.example.interruptId,
          status: 'resolved',
          value: { approved: true, decisionId: s.example.toolCallId },
        },
      ])
    );
    await flush();
    expect(strands.runs()).toBe(2);
    expect(readTurn(agent, resume)).toEqual(expectedTurn(resumed));

    strands.steps.finish();
    await flush();
    expect(readTurn(agent, resume)).toEqual(expectedTurn(finished));
  });

  it("keeps the post's pause control live when the session arrives after the first read", async () => {
    const strands = await strandsSession();
    const opened = deferred<AgentSession>();
    const agent = inject(() => opened.promise);
    // The post's computed, read by a template before createSession resolves.
    // It reads interrupts() first: before a session is adopted, checking
    // `resume` alone reads no signal, so the computed would never recompute.
    expect(post).toContain(
      'const pending = this.agent.interrupts()?.[0];\n  return this.agent.resume ? pending : undefined;'
    );
    const pause = computed(() => {
      const pending = agent.interrupts()?.[0];
      return agent.resume ? pending : undefined;
    });
    expect(pause()).toBeUndefined();

    opened.resolve(strands.session);
    await flush();
    agent.submit(s.example.request);
    await flush();
    strands.steps.callTool();
    strands.steps.pause();
    await flush();

    expect(pause()?.id).toBe(s.example.interruptId);
  });

  it('reads each step of a thread switch from the same agent', async () => {
    const strands = await strandsSession();
    const backend = threadBackend(strands.session);
    const agent = inject(backend.createSession);
    const messages = agent.messages;
    await flush();
    const submit = agent.submit(s.example.request);
    await flush();
    strands.steps.callTool();
    strands.steps.pause();
    expect(await submit).toBe('paused');
    const resume = agent.resume?.([
      {
        interruptId: s.example.interruptId,
        status: 'resolved',
        value: { approved: true, decisionId: s.example.toolCallId },
      },
    ]);
    await flush();
    strands.steps.finish();
    expect(await resume).toBe('success');
    backend.save(agent.messages());

    const [booked, empty, loading, loaded] = s.threads;
    expect(readThread(agent)).toEqual(expectedThread(booked));

    agent.switchThread(null);
    await flush();
    expect(readThread(agent)).toEqual(expectedThread(empty));

    agent.switchThread('thread-a');
    await flush();
    expect(readThread(agent)).toEqual(expectedThread(loading));

    backend.loadHistory();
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
      `agent.resume([{ interruptId: '${interruptId}', status: 'resolved', value: { approved: true, decisionId: '${toolCallId}' } }])`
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
