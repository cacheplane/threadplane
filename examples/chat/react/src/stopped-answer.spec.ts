// What this example shows of a stopped answer after a reload: a real session
// over a thread as the graph and the session save it, read by the example's
// own authorization.
import { createMessageContent } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import { createSession, type AgentTransport } from '@threadplane/langgraph';
import { expect, it } from 'vitest';
import type { GenUiMode } from './preference';
import { createShell } from './shell';

const FINISHED =
  '```answer-ui-v1\nfunction Answer() {\n  return (<stack><text>Hi</text></stack>)\n}\n```\n';
const CUT = '```answer-ui-v1\nfunction Answer() {\n  return (<stack><te';

type Wire = Record<string, unknown> & { readonly id: string };

/**
 * One thread. A run saves its question, with the mark `mark_question` puts on
 * one asked in Answer UI mode, streams an answer and hangs. Cancelled, it
 * saves nothing of that answer.
 */
function thread(): AgentTransport {
  let saved: Wire[] = [];
  let status: 'running' | 'interrupted' = 'running';
  return {
    async *stream(_assistant, _thread, input, signal, options) {
      options?.onRunCreated?.({ run_id: 'run', thread_id: 'thread' });
      const { messages, gen_ui_mode } = input as {
        messages: Wire[];
        gen_ui_mode: GenUiMode;
      };
      saved = messages.map((message) => ({
        ...message,
        ...(gen_ui_mode === 'answer-ui' && {
          additional_kwargs: { generative_ui_format: gen_ui_mode },
        }),
      }));
      yield { type: 'values', sseId: '1', data: { messages: saved } };
      yield {
        type: 'messages',
        sseId: '2',
        messages: [
          { type: 'AIMessageChunk', id: 'a1', content: FINISHED + CUT },
        ],
        messageMetadata: { langgraph_node: 'generate' },
      };
      await new Promise((resolve) =>
        signal.addEventListener('abort', resolve, { once: true })
      );
    },
    // The session follows a run by its id only when it could join it again.
    async *joinStream() {
      /* never joined here */
    },
    cancelRun: async () => {
      status = 'interrupted';
    },
    getRunStatus: async () => status,
    getHistory: async () =>
      [
        { values: { messages: saved }, next: [], tasks: [] },
      ] as unknown as Awaited<
        ReturnType<NonNullable<AgentTransport['getHistory']>>
      >,
    updateState: async (_thread, values) => {
      saved = [...saved, ...(values as { messages: Wire[] }).messages];
    },
  };
}

it.each([
  ['answer-ui', ['complete', 'incomplete']],
  ['a2ui', []],
] as const)(
  'a reload keeps the blocks a stopped %s answer had',
  async (mode, phases) => {
    const transport = thread();
    const open = () => {
      const shell = createShell({
        open: () =>
          createSession({
            assistantId: 'chat',
            threadId: 'thread',
            transport,
            rawMessages: true,
            autoLoad: true,
          }) as ReturnType<Parameters<typeof createShell>[0]['open']>,
        threadId: 'thread',
        mode,
      });
      const content = createMessageContent({
        answerUi: shell.accepts,
        parts: createMessageParts,
      });
      const messages = () => shell.getSnapshot().session.getSnapshot().messages;
      const blocks = () =>
        content
          .project(shell.getSnapshot().session.getSnapshot())
          .flatMap((row) => row.presentation.parts)
          .flatMap((part) => (part.type === 'answer-ui' ? [part.phase] : []));
      return { shell, messages, blocks };
    };

    const page = open();
    const { session } = page.shell.getSnapshot();
    await expect.poll(() => session.getSnapshot().status).toBe('idle');
    const run = session.submit('Show me');
    await expect.poll(() => page.messages().length).toBe(2);
    page.blocks();
    await session.stop();
    expect(await run).toBe('aborted');
    expect(page.blocks()).toEqual(phases);
    const written = async () =>
      (
        (await transport.getHistory?.(
          'thread',
          new AbortController().signal
        )) as { values: { messages: Wire[] } }[] | undefined
      )?.[0].values.messages.length;
    await expect.poll(written).toBe(2);
    page.shell.dispose();

    const reloaded = open();
    await expect.poll(() => reloaded.messages().length).toBe(2);
    expect(reloaded.messages()[1].content).toBe(FINISHED + CUT);
    expect(reloaded.blocks()).toEqual(phases);
    reloaded.shell.dispose();
  }
);
