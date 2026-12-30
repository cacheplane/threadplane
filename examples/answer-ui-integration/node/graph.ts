import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
  type MemorySaver,
} from '@langchain/langgraph';
import { type Audit, digest } from './audit';

export interface Turn {
  thread: string;
  turn: string;
  text: string;
  ref?: string;
}

export interface Broker {
  redeem(ref: string): Promise<number | undefined>;
  observed(valueDigest: string | null): Promise<void>;
}

// Only the scripted writer sees this private, augmented request.
async function writer(request: BaseMessage[], broker: Broker) {
  const current = request.at(-1)!;
  const part = Array.isArray(current.content) ? current.content[1] : undefined;
  const parsed =
    part?.type === 'text' && typeof part.text === 'string'
      ? JSON.parse(part.text).untrusted_controls.value
      : undefined;
  await broker.observed(Number.isSafeInteger(parsed) ? digest(parsed) : null);
  const content =
    current.content === 'Show slider'
      ? readFileSync(
          'examples/answer-ui-integration/slider.md',
          'utf8'
        ).trimEnd()
      : parsed === undefined
      ? 'Plain.'
      : 'Applied.';
  return new AIMessage({ id: randomUUID(), content });
}

// A fresh closure per authorized root run. The saver alone spans executions.
export function graphRun(
  turn: Turn,
  saver: MemorySaver,
  broker: Broker,
  audit: Audit,
  signal: AbortSignal
) {
  const graph = new StateGraph(MessagesAnnotation)
    .addNode('generate', async ({ messages }) => {
      const current = messages.at(-1);
      if (
        current?.type !== 'human' ||
        current.id !== turn.turn ||
        typeof current.content !== 'string'
      ) {
        throw new Error('Expected the admitted human turn.');
      }
      const copy = new HumanMessage({
        id: current.id,
        content: current.content,
      });
      if (turn.ref && current.content !== 'Show slider') {
        const value = await broker.redeem(turn.ref);
        if (Number.isSafeInteger(value)) {
          copy.content = [
            { type: 'text', text: current.content },
            {
              type: 'text',
              text: JSON.stringify({ untrusted_controls: { value } }),
            },
          ];
        }
      }
      signal.throwIfAborted();
      const reply = await writer([...messages.slice(0, -1), copy], broker);
      return { messages: [reply] };
    })
    .addEdge(START, 'generate')
    .addEdge('generate', END)
    .compile({ checkpointer: saver });
  const config = {
    configurable: { thread_id: turn.thread },
    signal,
    callbacks: [
      audit.localTracer(),
      {
        handleChainStart: (_chain: unknown, input: unknown) =>
          audit.inspect('callbacks', input),
        handleChainEnd: (output: unknown) => audit.inspect('callbacks', output),
        handleChainError: (error: Error) =>
          audit.inspect('errors', error.message),
      },
    ],
  };
  const input = {
    messages: [new HumanMessage({ id: turn.turn, content: turn.text })],
  };
  return { graph, input, config };
}
