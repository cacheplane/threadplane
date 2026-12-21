// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AgentTransport, StreamEvent } from '@threadplane/langgraph';
import { trip } from '../threadplane/scenario';
import { durableScenario as s, type DropCase } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-12-14-durable-agent-interfaces.mdx').split('\n---\n').slice(1).join('\n---\n');
// The adapter is lazy-loaded everywhere in the website, specs included.
let createSession: typeof import('@threadplane/langgraph').createSession;
beforeAll(async () => {
  ({ createSession } = await import('@threadplane/langgraph'));
});

/** The README with its line breaks folded, so a quoted sentence matches wherever it wraps. */
const README = read('libs/langgraph/src/runtime/README.md').replace(/\s+/g, ' ');

const byId = (id: DropCase['id']) => {
  const found = s.cases.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
};

/** The thread as the trip planner leaves it after its first answer. */
const firstTurn = [
  { type: 'human', id: 'q1', content: trip.questions[0] },
  { type: 'ai', id: 'a1', content: trip.answers[0] },
];
const answer = { type: 'ai', id: 'a2', content: trip.answers[1] };

function checkpoint(messages: unknown[]) {
  return {
    values: { messages },
    next: [],
    tasks: [],
    metadata: null,
    created_at: null,
    parent_checkpoint: null,
    checkpoint: { checkpoint_id: `saved-${messages.length}`, thread_id: 't', checkpoint_ns: '', checkpoint_map: {} },
  };
}

/**
 * A scripted LangGraph transport for one thread. Each run is created (and
 * counted) when `stream` is called; `script` decides what the run streams and
 * whether its stream closes early. History holds whatever the server saved.
 */
function server(options: { status: () => string; script: (run: number) => 'drop' | 'answer'; saved: () => boolean }) {
  const runs: unknown[] = [];
  const stream = vi.fn<AgentTransport['stream']>(async function* (_assistant, _thread, input, _signal, settings) {
    runs.push(input);
    settings?.onRunCreated?.({ run_id: `run-${runs.length}`, thread_id: 't' });
    const question = (input as { messages: unknown[] }).messages[0];
    if (options.script(runs.length) === 'answer') {
      const event: StreamEvent = { type: 'values', data: { messages: [...firstTurn, question, answer] } } as StreamEvent;
      yield event;
    }
  });
  const getRunStatus = vi.fn(async () => options.status() as never);
  const joinStream = vi.fn<NonNullable<AgentTransport['joinStream']>>(async function* () {
    yield* [];
  });
  const getHistory = vi.fn(async () => {
    const question = (stream.mock.calls.at(-1)?.[2] as { messages: unknown[] } | undefined)?.messages[0];
    return [checkpoint(options.saved() && question ? [...firstTurn, question, answer] : firstTurn)] as never;
  });
  const session = createSession({
    assistantId: trip.assistantId,
    threadId: 't',
    transport: { stream, getRunStatus, joinStream, getHistory } as unknown as AgentTransport,
  });
  return { session, runs, stream, getHistory, getRunStatus };
}

const lastText = (session: { getSnapshot(): { messages: readonly { content: string }[] } }) =>
  session.getSnapshot().messages.at(-1)?.content;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('durable interfaces figure: the real LangGraph session at each drop', () => {
  it('Before it arrived: a connection error, and Retry reads the thread before it sends once', async () => {
    const item = byId('unsent');
    const created: unknown[] = [];
    let historyReads = 0;
    let fail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const path = new URL(String(input)).pathname;
        if (path.endsWith('/runs/stream')) {
          if (fail) {
            fail = false;
            throw new TypeError('Failed to fetch');
          }
          const body = JSON.parse(String(init?.body)) as { input: { messages: unknown[] } };
          created.push(body.input);
          const messages = [...firstTurn, ...body.input.messages.map((m) => ({ type: 'human', ...(m as object) })), answer];
          return new Response(`event: values\ndata: ${JSON.stringify({ messages })}\n\n`, {
            headers: { 'content-type': 'text/event-stream' },
          });
        }
        if (path.endsWith('/history')) {
          historyReads += 1;
          return Response.json([checkpoint(firstTurn)]);
        }
        return new Response(null, { status: 404 });
      }),
    );
    const session = createSession({ assistantId: trip.assistantId, threadId: 't', apiUrl: 'https://runtime.example/api' });

    expect(await session.submit(s.question)).toBe('error');
    expect(session.getSnapshot().error).toMatchObject({
      kind: 'connection',
      recovery: 'retry',
      message: item.error?.message,
    });
    expect(item.error?.detail).toBeNull();
    expect(created).toHaveLength(item.runsBefore);
    const readsBeforeRetry = historyReads;
    const reads = (lines: readonly string[]) => lines.filter((line) => line.startsWith('Read the thread')).length;
    // A rejected fetch is not proof that nothing arrived: the session reads the thread at once.
    expect(readsBeforeRetry).toBe(reads(item.before));

    expect(await session.retry?.()).toBe('success');
    expect(historyReads).toBe(reads(item.after));
    expect(created).toHaveLength(item.runsAfter);
    expect(lastText(session)).toBe(s.answer);
    expect(item.action).toBe('Retry');
  });

  it('Mid-run: an interruption that only a status check can settle, with no second run', async () => {
    const item = byId('running');
    let status = 'running';
    let saved = false;
    const f = server({ status: () => status, script: () => 'drop', saved: () => saved });

    expect(await f.session.submit(s.question)).toBe('interrupted');
    expect(f.session.getSnapshot().error).toMatchObject({
      kind: 'interrupted',
      retryable: false,
      recovery: 'check',
      message: item.error?.message,
      detail: item.error?.detail,
    });
    expect(f.runs).toHaveLength(item.runsBefore);
    // Exact status says it is still running, so nothing reads the thread yet.
    expect(f.getRunStatus).toHaveBeenCalledTimes(1);
    expect(f.getHistory).not.toHaveBeenCalled();
    expect(item.before).toEqual(['Run started', 'Run status: running']);
    expect(item.action).toBe('Check status');

    // Still running: a check reads the run's status and changes nothing.
    const before = f.session.getSnapshot();
    await f.session.checkStatus?.();
    expect(f.session.getSnapshot()).toBe(before);

    status = 'success';
    saved = true;
    await f.session.checkStatus?.();
    expect(f.session.getSnapshot()).toMatchObject({ status: 'idle', error: undefined });
    expect(lastText(f.session)).toBe(s.answer);
    expect(f.runs).toHaveLength(item.runsAfter);
  });

  it('After it saved: the session reads the thread once at close and settles without an error', async () => {
    const item = byId('saved');
    const f = server({ status: () => 'success', script: () => 'drop', saved: () => true });

    expect(await f.session.submit(s.question)).toBe('success');
    expect(f.getRunStatus).toHaveBeenCalledTimes(1);
    expect(f.getHistory).toHaveBeenCalledTimes(1);
    expect(item.before.slice(1)).toEqual(['Run status: success', 'Read the thread: answer saved']);
    expect(f.session.getSnapshot()).toMatchObject({ status: 'idle', error: undefined });
    expect(lastText(f.session)).toBe(s.answer);
    expect(item.error).toBeNull();
    expect(item.action).toBeNull();
    expect(f.runs).toHaveLength(item.runsAfter);
  });

  it('Run failed: the server says so, Retry is offered, and it is a second run', async () => {
    const item = byId('failed');
    let status = 'error';
    const f = server({ status: () => status, script: (run) => (run === 1 ? 'drop' : 'answer'), saved: () => false });

    expect(await f.session.submit(s.question)).not.toBe('success');
    expect(f.session.getSnapshot().error).toMatchObject({
      kind: 'server',
      retryable: true,
      recovery: 'retry',
      message: item.error?.message,
    });
    expect(f.runs).toHaveLength(item.runsBefore);
    // The run's own status settled it: no history read, as the figure's log shows.
    expect(f.getRunStatus).toHaveBeenCalled();
    expect(f.getHistory).not.toHaveBeenCalled();
    expect(item.before).toEqual(['Run started', 'Run status: error']);

    status = 'success';
    expect(await f.session.retry?.()).toBe('success');
    expect(lastText(f.session)).toBe(s.answer);
    expect(f.runs).toHaveLength(item.runsAfter);
    expect(item.action).toBe('Retry');
  });
});

describe('durable interfaces post', () => {
  it('quotes the README for what it says the session does', () => {
    expect(README).toContain('the thread is read before anything is sent again');
    expect(README).toContain('("The conversation could not be loaded.")');
    expect(read('libs/langgraph/src/runtime/create-session.ts')).toContain(
      'an ambiguous failed\n   * run-creation POST must not silently create another run',
    );
    expect(read('apps/website/content/docs/angular/langgraph/guides/persistence.mdx')).toContain(
      '**Messages, state, tool calls and pending interrupts** come from the latest checkpoint.',
    );
    expect(read('cockpit/langgraph/durable-execution/react/README.md')).toContain(
      'The checkpoint panel reports the most recently completed node.',
    );
    expect(read('cockpit/langgraph/durable-execution/python/src/graph.py')).toContain(
      'graph.add_edge("analyze", "plan")',
    );
  });

  it('states the copy, answers and run counts the figure shows', () => {
    expect(post).toContain(`**${trip.questions[1]}**`);
    expect(post).toContain(`**${trip.answers[1]}**`);
    expect(post).toContain('**The conversation could not be loaded.**');
    expect(post).toContain('<DropFigure />');
    for (const item of s.cases) expect(post).toContain(`**${item.label}.**`);
    // A question sent again on a thread that already answered it is the third.
    expect(post).toContain('answer **Suggestion 3**');
  });

  it('names the three cases the README lets Retry send again', () => {
    expect(README).toContain(
      "reported that command's run as `error` or `timeout`, at close or through `checkStatus()`, when the command's thread could not be created, or when its creation request got no response at all",
    );
    expect(README).toContain('A submission keeps its user message id');
    expect(post).toContain('one of three cases where the session offers **Retry**');
    expect(post).toContain("a thread that couldn't be created and a run the server reports as failed");
    expect(post).toContain('with a status of `error` or `timeout`');
  });

  it('hedges what a busy server does with a second run, as the SDK documents it', () => {
    const types = read('node_modules/@langchain/langgraph-sdk/dist/types.d.ts');
    for (const strategy of ['"reject": Reject the new run.', '"interrupt": Interrupt the current run', '"enqueue": Queue up the new run']) {
      expect(types).toContain(strategy);
    }
    expect(post).toContain('it can reject the new run, queue it, or interrupt the first');
  });

  it('puts the thread check where both deployment guides put a gateway', () => {
    expect(read('apps/website/content/docs/react/langgraph/guides/deployment.mdx')).toContain(
      'Configure your gateway to authenticate requests, check thread access',
    );
    expect(read('apps/website/content/docs/angular/langgraph/guides/deployment.mdx')).toContain(
      'put a same-origin backend route, edge function, or API gateway in front of LangGraph',
    );
    expect(post).toContain('Both deployment guides put a gateway on your own origin in front of LangGraph');
  });

  it('shows the persistence snippets as the docs publish them', () => {
    const fences = [...post.matchAll(/```(?:tsx|ts)\n([\s\S]*?)\n```/g)].map((m) => m[1]);
    expect(fences).toHaveLength(2);
    const [react, angular] = fences;
    expect(read('apps/website/content/docs/react/langgraph/guides/persistence.mdx')).toContain(react);
    const angularDoc = read('apps/website/content/docs/angular/langgraph/guides/persistence.mdx');
    expect(angularDoc).toContain(
      angular
        .replace("apiUrl: 'http://localhost:2024'", "apiUrl: 'https://your-deployment.langgraph.app'")
        .replace("assistantId: 'trip'", "assistantId: 'persistence'"),
    );
  });

  it('spells every line it shows as a whole literal', () => {
    const source = readFileSync(join(__dirname, 'DropFigure.tsx'), 'utf8');
    const phrases = [...source.matchAll(/`([^`]*)`/g)]
      .map(([, body]) => body)
      .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
    expect(phrases).toEqual([]);
    for (const item of s.cases) {
      expect(s.runLabels[item.runsBefore]).toBe(`Runs for this question: ${item.runsBefore}`);
      expect(s.runLabels[item.runsAfter]).toBe(`Runs for this question: ${item.runsAfter}`);
      for (const line of [...item.before, ...item.after]) {
        if (line.includes('→')) expect(line.endsWith(trip.answers[1])).toBe(true);
      }
    }
  });
});
