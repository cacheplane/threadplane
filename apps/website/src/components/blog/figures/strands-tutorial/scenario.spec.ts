// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  strandsScenario as s,
  type StreamItem,
  type StreamStep,
} from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read(
  'apps/website/content/blog/2026-08-09-build-an-aws-strands-agent-ui-in-angular-with-ag-ui.mdx'
)
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

type Frame = { type: string; [key: string]: unknown };
const frames = (path: string): Frame[] =>
  read(path)
    .split('\n\n')
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice(6)));

/** How the figure prints an event's payload. */
function detail(frame: Frame): string {
  switch (frame.type) {
    case 'TEXT_MESSAGE_CONTENT':
      return JSON.stringify(frame['delta']);
    case 'TEXT_MESSAGE_START':
      return String(frame['role']);
    case 'TOOL_CALL_START':
      return String(frame['toolCallName']);
    case 'TOOL_CALL_ARGS':
      return String(frame['delta']);
    case 'TOOL_CALL_RESULT':
      return JSON.stringify(frame['content']);
    case 'RUN_FINISHED':
      return String((frame['outcome'] as { type: string }).type);
    case 'MESSAGES_SNAPSHOT': {
      const count = (frame['messages'] as unknown[]).length;
      return count === 1 ? '1 message' : `${count} messages`;
    }
    default:
      return '';
  }
}

/** Arguments as the figure prints them: `{"key": value}`, one space after each colon. */
const printArgs = (args: Record<string, unknown>) =>
  `{${Object.entries(args)
    .map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`)
    .join(', ')}}`;

// A lazy-loaded library: specs import it dynamically (lint forbids a static import).
type Snapshot = ReturnType<
  ReturnType<
    typeof import('@threadplane/ag-ui')['createSession']
  >['getSnapshot']
>;

/** What the chat shows: the user's and assistant's words, and each tool call in place. */
function items(snapshot: Snapshot): StreamItem[] {
  const calls = new Map(snapshot.toolCalls.map((call) => [call.id, call]));
  const shown: StreamItem[] = [];
  for (const message of snapshot.messages as {
    role: string;
    content?: unknown;
    toolCallIds?: string[];
  }[]) {
    if (message.role === 'user')
      shown.push({ kind: 'user', text: String(message.content) });
    if (message.role !== 'assistant') continue;
    for (const id of message.toolCallIds ?? []) {
      const call = calls.get(id);
      if (!call) continue;
      const tool: StreamItem = {
        kind: 'tool',
        name: call.name,
        args: printArgs(call.args as Record<string, unknown>),
        status: call.status as 'running' | 'complete',
      };
      shown.push(
        'result' in call
          ? { ...tool, result: JSON.stringify(call.result) }
          : tool
      );
    }
    if (typeof message.content === 'string' && message.content)
      shown.push({ kind: 'assistant', text: message.content });
  }
  return shown;
}

/**
 * Feed a captured stream to a real session one event at a time, as a server
 * would, and record what the session holds after each. The capture's own run
 * and message ids are swapped for the ones this session sent.
 */
async function replay(path: string): Promise<StreamStep[]> {
  const source = frames(path);
  const runId = String(source[0]['runId']);
  const threadId = String(source[0]['threadId']);
  const user = (
    source.find((frame) => frame.type === 'MESSAGES_SNAPSHOT')?.[
      'messages'
    ] as { id: string; content: string }[]
  )[0];
  let request: { runId: string; messages: { id: string }[] } | undefined;
  let push!: (chunk: string | null) => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      push = (chunk) =>
        chunk === null
          ? controller.close()
          : controller.enqueue(new TextEncoder().encode(chunk));
    },
  });
  const { createSession } = await import('@threadplane/ag-ui');
  const session = createSession({
    url: 'https://strands.invalid/invocations',
    threadId,
    fetch: (async (_url: unknown, init?: { body?: unknown }) => {
      request = JSON.parse(String(init?.body));
      return new Response(body, {
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const done = session.submit(user.content);
  await settle();
  if (!request) throw new Error('The session sent no request');
  const sent = request;
  const step = (event: string, frame?: Frame): StreamStep => {
    const snapshot = session.getSnapshot();
    return {
      event,
      detail: frame ? detail(frame) : '',
      status: snapshot.status as StreamStep['status'],
      items: items(snapshot),
    };
  };
  const steps = [step('submit()')];
  for (const frame of source) {
    const wire = JSON.stringify(frame)
      .replaceAll(JSON.stringify(runId), JSON.stringify(sent.runId))
      .replaceAll(JSON.stringify(user.id), JSON.stringify(sent.messages[0].id));
    push(`data: ${wire}\n\n`);
    await settle();
    steps.push(step(frame.type, frame));
  }
  push(null);
  expect(await done).toBe('success');
  await session.dispose();
  return steps;
}

describe('Strands tutorial figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/ag-ui'), 60_000);

  it.each(s.streams.map((stream) => [stream.id, stream] as const))(
    'the %s stream is what the real session holds after each event',
    async (_id, stream) => {
      expect(await replay(stream.fixture)).toEqual(stream.steps);
    }
  );

  it('ends each stream idle with an answer on screen', () => {
    // One stepper serves both streams.
    expect(new Set(s.streams.map((stream) => stream.steps.length)).size).toBe(
      1
    );
    for (const stream of s.streams) {
      const last = stream.steps.at(-1);
      expect(last?.event).toBe('RUN_FINISHED');
      expect(last?.status).toBe('idle');
      expect(last?.items.some((item) => item.kind === 'assistant')).toBe(true);
      expect(
        stream.steps.slice(0, -1).every((step) => step.status === 'running')
      ).toBe(true);
    }
  });

  it("captures the tool stream from the post's own curl request", () => {
    const [tool] = s.streams.filter((stream) => stream.id === 'tool');
    const asked = /"content": "(Count the words in: [^"]+)"/.exec(post)?.[1];
    expect(asked).toBeDefined();
    expect(tool.steps[0].items).toEqual([{ kind: 'user', text: asked }]);
    const sentence = asked?.replace('Count the words in: ', '') ?? '';
    const result = frames(tool.fixture).find(
      (frame) => frame.type === 'TOOL_CALL_RESULT'
    );
    // word_count from server.py: len(text.split())
    expect(result?.['content']).toBe(
      String(sentence.trim().split(/\s+/).length)
    );
    for (const id of ['local-thread-1', 'local-run-1', 'message-1']) {
      expect(post).toContain(`"${id}"`);
      expect(read(tool.fixture)).toContain(`"${id}"`);
    }
  });

  it('keeps the script that captured word-count.sse beside it, sending the post’s request', () => {
    const script = read(
      'apps/website/src/components/blog/figures/strands-tutorial/capture-word-count.py'
    );
    const sentence =
      /SENTENCE = "([^"]+)"/.exec(script)?.[1] ?? 'missing sentence';
    expect(post).toContain(`"content": "Count the words in: ${sentence}"`);
    expect(
      read(
        'apps/website/src/components/blog/figures/strands-tutorial/word-count.sse'
      )
    ).toContain(sentence);
    for (const field of ['local-thread-1', 'local-run-1', 'message-1'])
      expect(script).toContain(`"${field}"`);
  });

  it('installs exactly the pins of the Strands example, as the post says', () => {
    const pinned = (text: string) =>
      [...text.matchAll(/([a-z][a-z0-9-]*)==([0-9][^\s\\]*)/g)]
        .map(([, name, version]) => `${name}==${version}`)
        .sort();
    const expected = Object.entries(s.pins)
      .map(([name, version]) => `${name}==${version}`)
      .sort();
    expect(pinned(read('examples/strands/requirements.txt'))).toEqual(expected);
    const install =
      /\n(python -m pip install[\s\S]*?)\n```/.exec(post)?.[1] ?? '';
    expect(pinned(install)).toEqual(expected);
    expect(post).toContain('These are the same pins as the [Strands example]');
    expect(post).toContain(
      `@threadplane/angular@${s.threadplaneVersion} @threadplane/ag-ui@${s.threadplaneVersion}`
    );
  });

  it("serves the shape the repo's AgentCore entry point serves", () => {
    const agentcore = read(
      'cockpit/runtimes/aws-strands/python/src/agentcore.py'
    );
    const docs = read(
      'apps/website/content/docs/angular/runtimes/aws-strands/agentcore.mdx'
    );
    for (const source of [post, agentcore]) {
      expect(source).toContain('create_strands_app(');
      expect(source).toContain('path="/invocations"');
      expect(source).toContain('ping_path="/ping"');
    }
    expect(docs).toContain('{"status":"healthy"}');
    expect(post).toContain('`{"status":"healthy"}`');
    expect(docs).toContain('listens on port `8080`');
    for (const path of [s.agentCore.local, s.agentCore.hosted]) {
      expect(path.hops.join(' ')).toMatch(/8080|own origin/);
    }
    expect(s.agentCore.hosted.hops.at(-1)).toBe(
      'AgentCore runs the same container: POST /invocations and GET /ping on port 8080.'
    );
    expect(post).toContain(s.agentCore.local.browserUrl);
  });

  it('matches the post', () => {
    expect(post).toContain('<StrandsStreamFigure />');
    expect(post).toContain('<AgentCorePathFigure />');
    expect(post).toContain(
      '`agent.status()` stays `running` until `RUN_FINISHED`'
    );
    expect(post).toContain(
      'Your message is in `agent.messages()` before the first event arrives'
    );
    expect(s.streams.map((stream) => stream.steps[0].items.length)).toEqual([
      1, 1,
    ]);
  });

  it('the figures render whole literals rather than building words around values', () => {
    for (const file of ['StrandsStreamFigure.tsx', 'AgentCorePathFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter(
          (body) =>
            body.includes('${') &&
            /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, ''))
        );
      expect(phrases, file).toEqual([]);
    }
  });
});
