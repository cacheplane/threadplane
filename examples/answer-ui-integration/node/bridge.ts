// Test-only projection of a root text send. No production LangGraph API,
// AG-UI LangGraph bridge, tool lifecycle, remote stop or fork semantics.
import { randomUUID } from 'node:crypto';
import { EventSchema, RunAgentInputSchema } from '@ag-ui/core/schemas';
import { EventEncoder } from '@ag-ui/encoder';
import type { BaseMessage } from '@langchain/core/messages';
import type { MemorySaver } from '@langchain/langgraph';
import { z } from 'zod';
import type { Audit } from './audit';
import { graphRun, type Broker, type Turn } from './graph';

const encoder = new EventEncoder();
const text = z.string().min(1);
const nativeInput = z.object({
  input: z.object({
    messages: z
      .array(
        z.object({
          type: z.literal('human'),
          id: text,
          content: text,
        })
      )
      .length(1),
    tp_ref: text.optional(),
  }),
  checkpoint: z.null().optional(),
  checkpoint_id: z.null().optional(),
});
const props = z.object({ tp_ref: text.optional(), tp_mode: text.optional() });

export function readRun(path: string, body: unknown) {
  if (path === '/agent') {
    const run = RunAgentInputSchema.parse(body);
    const current = run.messages.at(-1);
    if (current?.role !== 'user' || run.tools.length) {
      throw new Error('This probe accepts only a text send.');
    }
    const { tp_ref, tp_mode } = props.parse(run.forwardedProps ?? {});
    return {
      thread: text.parse(run.threadId),
      runId: text.parse(run.runId),
      turn: text.parse(current.id),
      text: text.parse(current.content),
      agui: true,
      ref: tp_mode === 'answer-ui' ? tp_ref : undefined,
    };
  }
  const match = /^\/threads\/([^/]+)\/runs\/stream$/.exec(path);
  if (!match) throw new Error('Unsupported probe route.');
  const { input } = nativeInput.parse(body);
  const [current] = input.messages;
  return {
    thread: match[1],
    runId: randomUUID(),
    turn: current.id,
    text: current.content,
    agui: false,
    ref: input.tp_ref,
  };
}

function wireMessage({ type, id, content }: BaseMessage) {
  return { type, id, content };
}

function agEvent(event: unknown) {
  return encoder.encodeSSE(EventSchema.parse(event));
}
function nativeEvent(name: string, data: unknown) {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function* events(
  run: Turn & { runId: string; agui: boolean },
  saver: MemorySaver,
  broker: Broker,
  audit: Audit,
  signal: AbortSignal
) {
  const { graph, input, config } = graphRun(run, saver, broker, audit, signal);
  const ids = { threadId: run.thread, runId: run.runId };
  yield run.agui
    ? agEvent({ type: 'RUN_STARTED', ...ids })
    : nativeEvent('metadata', { run_id: run.runId, attempt: 1 });
  const stream = await graph.stream(input, {
    ...config,
    streamMode: ['messages', 'values', 'updates'],
  });
  for await (const [mode, value] of stream) {
    audit.inspect('stream', [mode, value]);
    signal.throwIfAborted();
    if (mode === 'messages') {
      const [message, metadata] = value;
      if (message.type !== 'ai' || metadata.langgraph_node !== 'generate')
        continue;
      if (run.agui) {
        const messageId = message.id;
        yield agEvent({
          type: 'TEXT_MESSAGE_START',
          messageId,
          role: 'assistant',
        });
        yield agEvent({
          type: 'TEXT_MESSAGE_CONTENT',
          messageId,
          delta: message.content,
        });
        yield agEvent({ type: 'TEXT_MESSAGE_END', messageId });
      } else {
        yield nativeEvent('messages', [wireMessage(message), metadata]);
      }
    } else if (!run.agui && mode === 'values') {
      yield nativeEvent('values', {
        messages: value.messages.map(wireMessage),
      });
    } else if (!run.agui && mode === 'updates' && value.generate) {
      yield nativeEvent('updates', {
        generate: { messages: value.generate.messages.map(wireMessage) },
      });
    }
  }
  audit.inspect('snapshot', await graph.getState(config));
  for await (const state of graph.getStateHistory(config))
    audit.inspect('history', state);
  if (run.agui) yield agEvent({ type: 'RUN_FINISHED', ...ids });
}
