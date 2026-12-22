import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The error-handling guide covers both adapters, so its claims about which
// `server` errors are retryable are checked against a real session of each,
// with only `fetch` replaced.
const { createSession: agUiSession } = await import('@threadplane/ag-ui');
const { createSession: langGraphSession } = await import('@threadplane/langgraph');

const page = readFileSync(
  join(__dirname, '../../content/docs/angular/chat/guides/error-handling.mdx'),
  'utf8',
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const STATUSES = [400, 404, 429, 500, 502, 503] as const;
const sse = (body: string) => new Response(body, { headers: { 'content-type': 'text/event-stream' } });

async function agUi(reply: (run: { threadId: string; runId: string }) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { threadId, runId } = JSON.parse(String(init?.body)) as { threadId: string; runId: string };
      return reply({ threadId, runId });
    }),
  );
  const session = agUiSession({ url: 'http://localhost:8000/agent' });
  await session.submit('Hello');
  return session.getSnapshot().error;
}

async function langGraph(failing: 'thread' | 'run', reply: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/threads')) {
        return failing === 'thread'
          ? reply()
          : Response.json({ thread_id: 'thread-1', created_at: '', updated_at: '', metadata: {}, status: 'idle', values: {} });
      }
      if (path.endsWith('/runs/stream')) return reply();
      if (path.endsWith('/history')) return Response.json([]);
      return new Response(null, { status: 404 });
    }),
  );
  const session = langGraphSession({
    assistantId: 'agent',
    apiUrl: 'https://runtime.example/api',
    clientOptions: { maxRetries: 0 },
  });
  try {
    await session.submit('Hello');
    return session.getSnapshot().error;
  } finally {
    await session.dispose();
  }
}

describe('a server error on AG-UI', () => {
  it.each(STATUSES)('an HTTP %i is not retryable', async (status) => {
    expect(await agUi(() => new Response('PRIVATE', { status }))).toMatchObject({
      kind: 'server',
      status,
      retryable: false,
      recovery: 'none',
    });
  });

  it("is retryable when the backend ends the run with its own RUN_ERROR", async () => {
    // The backend answers for the run the session asked for, with its ids.
    const error = await agUi((run) =>
      sse(
        [{ type: 'RUN_STARTED', ...run }, { type: 'RUN_ERROR', message: 'Provider timed out' }]
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join(''),
      ),
    );
    expect(error).toMatchObject({ kind: 'server', retryable: true, recovery: 'retry' });
  });
});

describe('a server error on LangGraph', () => {
  it.each(STATUSES)('an HTTP %i creating the thread is retryable', async (status) => {
    expect(await langGraph('thread', () => new Response('PRIVATE', { status }))).toMatchObject({
      kind: 'server',
      status,
      retryable: true,
      recovery: 'retry',
    });
  });

  it.each(STATUSES)('an HTTP %i starting the run offers a status check, not a retry', async (status) => {
    expect(await langGraph('run', () => new Response('PRIVATE', { status }))).toMatchObject({
      kind: 'server',
      status,
      retryable: false,
      recovery: 'check',
    });
  });

  it('an error the backend sends on the stream offers a status check, not a retry', async () => {
    const error = await langGraph('run', () => sse('event: error\ndata: {"error":"ValueError","message":"Bad input"}\n\n'));
    expect(error).toMatchObject({ kind: 'server', message: 'Bad input', retryable: false, recovery: 'check' });
  });
});

describe('the error-handling guide', () => {
  it('never says a status code alone makes a server error retryable', () => {
    expect(page).not.toMatch(/5xx\)? (errors )?(are )?\(?retryable/i);
    expect(page).not.toContain('`5xx` (retryable)');
  });

  it('names the cases that are retryable on each adapter', () => {
    expect(page).toContain('`RUN_ERROR`');
    expect(page).toContain('creating the thread');
    expect(page).toContain("`recovery: 'check'`");
  });
});
