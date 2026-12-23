import { startAnswer } from './client';
import {
  viewChange as encodeChange,
  viewKey as encodeKey,
  viewPointer as encodePointer,
} from './primitives';
import type { PointerPhase } from './api.js';
export type { PointerPhase } from './api.js';
/** Encode integer coordinates in the enclosing SVG viewBox for answer.input. */
export function viewPointer(
  itemIndex: number,
  phase: PointerPhase,
  x: number,
  y: number
): number {
  return encodePointer(itemIndex, phase, x, y);
}
/** Encode a navigation or activation key for the focused item. Throws for unsupported keys. */
export function viewKey(itemIndex: number, key: string): number {
  return encodeKey(itemIndex, key);
}
/** Encode the value of a range or checkbox at a zero-based view item index for answer.input. */
export function viewChange(itemIndex: number, value: number | boolean): number {
  return encodeChange(itemIndex, value);
}
export type {
  AnswerBindingOptions,
  AnswerSource,
  AnswerSnapshot,
  AnswerActions,
  WorkerPolicy,
} from './binding.js';
import {
  createWorkerPool as makePool,
  type WorkerPool as InternalPool,
} from './pool';
import { readLive } from './live';
import { warm } from './wasm';
import { publicProgram, validateFrame as validate } from './protocol';
import type {
  Answer,
  AnswerOptions,
  PoolOptions,
  WorkerPool,
  Frame,
  StreamEvent,
} from './api.js';
export type {
  Answer,
  AnswerError,
  InputRejection,
  NodeId,
  AnswerNode,
  ViewItem,
  AnswerOptions,
  AnswerPhase,
  Chart,
  Frame,
  PoolOptions,
  Program,
  StreamEvent,
  WorkerPool,
} from './api.js';

const pools = new WeakMap<WorkerPool, InternalPool>();
/** Create one group for answers that may share a scheduling and failure boundary. */
export function createWorkerPool(options: PoolOptions = {}): WorkerPool {
  const pool = makePool({
    size: options.size,
    idleMs: options.idleMs,
    mode: options.compact ? 'compact' : 'shared',
    onSize: options.onSize,
  });
  const handle = {
    get size() {
      return pool.size;
    },
    dispose() {
      pool.dispose();
      pools.delete(handle);
    },
  };
  pools.set(handle, pool);
  return handle;
}

/**
 * Start fetching and compiling the guest engine, so the first answer does
 * not wait for it. Call it when an answer is expected. It can be called more
 * than once, and a failure is left for the answer itself to report.
 */
export function prepareAnswers(options: { compact?: boolean } = {}): void {
  void warm(options.compact ? 'compact' : 'shared').catch(() => undefined);
}

/** Start an isolated answer. Workers are dedicated unless a pool is supplied. */
export function createAnswer(options: AnswerOptions): Answer {
  const pool = options.pool ? pools.get(options.pool) : undefined;
  if (options.pool && !pool) throw Error('Invalid or disposed worker pool');
  const session = startAnswer(options.onFrame, options.onError, {
    onInputRejected: options.onInputRejected,
    target: options.target,
    draw: options.drawOffscreen,
    onPhase: options.onPhase,
    pool,
    mode: options.compact ? 'compact' : 'shared',
  });
  return {
    install(program) {
      // Reject legacy trusted fixture programs, including from untyped JS callers.
      session.install(
        program?.kind === 'append' ||
          (program?.kind === 'init' && program.selective === true)
          ? program
          : null
      );
    },
    input: session.input,
    whenFrame: session.whenFrame,
    dispose: session.dispose,
  };
}

/** Decode a trusted newline-delimited stream, including the required terminal event. */
export function readAnswerStream(
  body: ReadableStream<Uint8Array>,
  receive: (event: StreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  return readLive(
    body,
    (event) => {
      if (event.type !== 'program') return receive(event);
      receive({ type: 'program', program: publicProgram(event.program) });
    },
    signal
  );
}

/** Validate component data at a host boundary. */
export function validateFrame(data: unknown): Frame {
  return validate(data);
}
