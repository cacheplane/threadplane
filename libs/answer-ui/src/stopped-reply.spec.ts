// What a stopped or failed reply leaves on the page, from a real AG-UI session
// through its saved thread and back after a reload.
import { expect, test } from 'vitest';
import {
  createSession,
  type SessionPersistence,
  type ThreadRecord,
} from '@threadplane/ag-ui';
import { createMessageContent } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';

const whole =
  '```answer-ui-v1\nfunction Answer() {\n  return (<stack><text>Hi</text></stack>)\n}\n```\n';
const cut = '```answer-ui-v1\nfunction Answer() {\n  return (<stack><te';

/** Keeps one thread in memory, as a store in the browser would. */
function memory(): SessionPersistence {
  let saved: ThreadRecord | null = null;
  return {
    namespace: 'app',
    store: {
      load: async () => structuredClone(saved),
      compareAndSwap: async (_key, _revision, next) => {
        saved = structuredClone(next);
        return true;
      },
    },
  };
}

/** A server whose stream the test writes. */
function server() {
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  let run: { readonly threadId: string; readonly runId: string };
  const encoder = new TextEncoder();
  return {
    fetch: (async (_url: unknown, init?: RequestInit) => {
      run = JSON.parse(String(init?.body));
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          stream = controller;
          init?.signal?.addEventListener('abort', () =>
            controller.error(init.signal?.reason)
          );
        },
      });
      return new Response(body, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as typeof fetch,
    open: () => stream !== undefined,
    send(...events: readonly Record<string, unknown>[]) {
      for (const event of events) {
        const { threadId, runId } = run;
        const data =
          event['type'] === 'RUN_STARTED'
            ? { ...event, threadId, runId }
            : event;
        stream?.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      }
    },
    drop: () => stream?.close(),
  };
}

const text = (messageId: string, delta: string) => [
  { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
  { type: 'TEXT_MESSAGE_CONTENT', messageId, delta },
];
const call = [
  { type: 'TEXT_MESSAGE_END', messageId: 'a1' },
  {
    type: 'TOOL_CALL_START',
    toolCallId: 'c1',
    toolCallName: 'lookup',
    parentMessageId: 'a1',
  },
  { type: 'TOOL_CALL_ARGS', toolCallId: 'c1', delta: '{}' },
];

test.each([
  [
    'Stop in the fourth block',
    'aborted',
    text('a1', whole.repeat(3) + cut),
    3,
    1,
  ],
  [
    'a lost connection in the second block',
    'interrupted',
    text('a1', whole + cut),
    1,
    1,
  ],
  [
    'an error after the answer was written',
    'error',
    [
      ...text('a1', whole + whole),
      { type: 'TEXT_MESSAGE_END', messageId: 'a1' },
    ],
    2,
    0,
  ],
  [
    'Stop during a later step',
    'aborted',
    [...text('a1', whole), ...call],
    1,
    0,
  ],
] as const)(
  '%s leaves every finished block, also after a reload',
  async (_name, outcome, events, finished, unclosed) => {
    const persistence = memory();
    const { fetch, open, send, drop } = server();
    const options = {
      url: 'http://test.local/run',
      threadId: 't1',
      persistence,
    };
    const session = createSession({ ...options, fetch });
    const content = createMessageContent({
      answerUi: () => true,
      parts: createMessageParts,
    });
    const blocks = (of = session, projector = content) =>
      projector
        .project(of.getSnapshot())
        .flatMap((row) => row.presentation.parts)
        .filter((part) => part.type === 'answer-ui');

    const submitted = session.submit('Hello');
    await expect.poll(open).toBe(true);
    send({ type: 'RUN_STARTED' }, ...events);
    await expect.poll(() => blocks().length).toBe(finished + unclosed);
    const keys = blocks().map((block) => block.key);
    if (outcome === 'error') send({ type: 'RUN_ERROR', message: 'Refused' });
    else if (outcome === 'interrupted') drop();
    else session.stop();
    expect(await submitted).toBe(outcome);

    const left = blocks();
    expect(left.map(({ phase, reason }) => reason ?? phase)).toEqual([
      ...Array(finished).fill('complete'),
      ...Array(unclosed).fill('unclosed'),
    ]);
    expect(left.map((block) => block.key)).toEqual(keys);
    await session.dispose();

    const reloaded = createSession({ ...options, fetch });
    await reloaded.ready;
    const fresh = createMessageContent({
      answerUi: () => true,
      parts: createMessageParts,
    });
    expect(blocks(reloaded, fresh)).toEqual(left);
    expect(
      reloaded.getSnapshot().messages.find(({ id }) => id === 'a1')?.delivery
    ).toMatchObject({ outcome });
    await reloaded.dispose();
  }
);
