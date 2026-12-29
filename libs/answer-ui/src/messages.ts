import type { AgentError, AgentSnapshot, Message } from '@threadplane/core';
import {
  answerUiEligible,
  answerUiLimits,
} from '@threadplane/content/messages';
import type { AnswerUiSource } from './binding.js';
import { loadFile, reportCompiler } from './part-feed.js';
export {
  createPartFeed,
  type AnswerUiPart,
  type PartFeed,
} from './part-feed.js';

// The compiler carries the parser. Load it when a source is first read, so
// importing this entry costs nothing until then.
const loadCompiler = () => import('./page-compiler');

type MessageSubscription = {
  getSnapshot(): { readonly messages: readonly Message[] };
  subscribe(notify: () => void): () => void;
};

/** Identifies a block by its assistant message ID and zero-based index within that message. */
export interface AnswerUiLocation {
  readonly id: string;
  /**
   * Not part of a block's identity. It changes when history reloads and the
   * answer did not, so `fromAgentMessage` ignores it.
   */
  readonly generation?: string;
  readonly index: number;
}

type Source = Extract<AnswerUiSource, (signal: AbortSignal) => unknown>;
type Sink = {
  append(text: string): void;
  finish(): void;
  fail(error: unknown): void;
};

// The Response stays local to the existing bindings.
// Only the restricted compiler sees the source. The renderer still receives programs.
function compileStream(
  observe: (sink: Sink, signal: AbortSignal) => () => void,
  index: number
): Source {
  return async (signal) => {
    signal.throwIfAborted();
    const { createMessageCompiler } = await loadFile(
      loadCompiler,
      signal,
      reportCompiler
    );
    signal.throwIfAborted();
    const lifetime = new AbortController();
    let release: (() => void) | undefined;
    function dispose() {
      signal.removeEventListener('abort', abort);
      lifetime.abort();
      release?.();
      release = undefined;
    }
    function abort() {
      fail(signal.reason);
    }
    let fail: Sink['fail'];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const emit = (event: unknown) =>
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        let revision = 0;
        const message = createMessageCompiler(
          (slot, program) => {
            if (slot !== index) return;
            revision = program.revision;
            emit({ type: 'program', program });
          },
          { onlyIndex: index }
        );
        lifetime.signal.addEventListener('abort', message.dispose, {
          once: true,
        });
        fail = (error) => {
          if (lifetime.signal.aborted) return;
          controller.error(error);
          dispose();
        };
        signal.addEventListener('abort', abort, { once: true });
        try {
          release = observe(
            {
              append(text) {
                if (!lifetime.signal.aborted) message.push(text);
              },
              finish() {
                if (lifetime.signal.aborted) return;
                message.finish();
                if (!revision) throw Error('Missing interactive block');
                emit({ type: 'done', revision });
                controller.close();
                dispose();
              },
              fail,
            },
            lifetime.signal
          );
          // A restored message may finish inside observe, before it returns.
          if (lifetime.signal.aborted) dispose();
        } catch (error) {
          fail(error);
        }
      },
      cancel: dispose,
    });
    return new Response(body, {
      headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
}

/**
 * Host-selected assistant block on an authorized route, for a host with no
 * message projector. Retain the source across token updates. Any assistant
 * message qualifies, including one that carries tool calls: blocks are read
 * from its text only. A block whose closing fence arrived stays when the reply
 * is stopped or fails. A renderer that already holds the block uses
 * {@link createPartFeed} instead.
 */
export function fromAgentMessage(
  session: MessageSubscription,
  { id, index }: AnswerUiLocation
): Source {
  if (!Number.isInteger(index) || index < 0 || index >= answerUiLimits().blocks)
    throw Error('Invalid answer index');
  return compileStream((sink) => {
    let prefix = '';
    function read() {
      try {
        const next = session.getSnapshot().messages.find((m) => m.id === id);
        if (!next || !answerUiEligible(next))
          throw Error('Interactive message replaced or unsupported');
        const { delivery } = next;
        if (next.content.startsWith(prefix)) {
          if (next.content.length > prefix.length)
            sink.append(next.content.slice(prefix.length));
          prefix = next.content;
          // Identical text replayed from a prefix catches up before it grows.
        } else if (
          delivery.phase === 'complete' ||
          !prefix.startsWith(next.content)
        )
          throw Error('Interactive message replaced or unsupported');
        // However the reply ended. This throws when the block's closing fence
        // never arrived, and a block that has one is whole.
        if (delivery.phase === 'complete') sink.finish();
      } catch (error) {
        sink.fail(error);
      }
    }
    const release = session.subscribe(read);
    read();
    return release;
  }, index);
}

/** Converts one B4.run event stream into snapshots of a single assistant message for subscribers. */
export interface B4MessageFeed extends MessageSubscription {
  getSnapshot(): AgentSnapshot;
  consume(
    frames: AsyncIterable<{ event: string; data: unknown }>,
    signal?: AbortSignal
  ): Promise<void>;
}

/** Observe a single native B4.run POST. The application owns transport and abort.
 * A second subscriber can read the current message without reopening the run. */
export function createB4MessageFeed({
  id,
  generation,
}: {
  readonly id: string;
  readonly generation: string;
}): B4MessageFeed {
  const listeners = new Set<() => void>();
  let snapshot: AgentSnapshot = Object.freeze({
    status: 'idle',
    messages: Object.freeze([]),
    toolCalls: Object.freeze([]),
  });
  let started = false;
  let content = '';
  function publish(
    outcome?: 'success' | 'aborted' | 'interrupted' | 'error',
    error?: AgentError
  ) {
    const delivery = Object.freeze(
      outcome
        ? { phase: 'complete' as const, generation, outcome }
        : { phase: 'streaming' as const, generation }
    );
    const message: Message = Object.freeze({
      id,
      role: 'assistant',
      content,
      delivery,
    });
    snapshot = Object.freeze({
      status: !outcome ? 'running' : outcome === 'error' ? 'error' : 'idle',
      messages: Object.freeze([message]),
      toolCalls: snapshot.toolCalls,
      ...(error ? { error } : {}),
    });
    for (const notify of [...listeners]) {
      try {
        notify();
      } catch {
        /* A view cannot reject a run. */
      }
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    async consume(
      frames: AsyncIterable<{ event: string; data: unknown }>,
      signal?: AbortSignal
    ) {
      if (started) throw Error('B4 feed already started');
      started = true;
      let ended = false;
      try {
        signal?.throwIfAborted();
        for await (const { event, data } of frames) {
          signal?.throwIfAborted();
          if (event === 'usage' || event === 'reasoning') continue;
          if (event === 'message_end' && !ended) {
            ended = true;
            continue;
          }
          if (event === 'chunk' && !ended && typeof data === 'string') {
            if (content.length + data.length > answerUiLimits().messageUnits)
              throw Error('Message too large');
            content += data;
            publish();
            continue;
          }
          if (event === 'interrupt') {
            publish('interrupted');
            return;
          }
          if (
            event === 'done' &&
            data &&
            typeof data === 'object' &&
            'output' in data
          ) {
            const output = data.output;
            if (output && typeof output === 'object') {
              if ('cancelled' in output && output.cancelled) {
                publish('aborted');
                return;
              }
              if (
                'messages' in output &&
                Array.isArray(output.messages) &&
                !('error' in output) &&
                content
              ) {
                publish('success');
                return;
              }
              // Why the run failed, as the server says it.
              if ('error' in output && typeof output.error === 'string')
                throw Error(output.error);
            }
          }
          throw Error('Expected one B4 assistant response');
        }
        throw Error('B4 run ended without a terminal event');
      } catch (error) {
        if (signal?.aborted) publish('aborted');
        else
          publish(
            'error',
            Object.freeze({
              kind: 'server',
              message: error instanceof Error ? error.message : String(error),
              retryable: false,
            })
          );
        throw error;
      }
    },
  };
}
