import { startAnswerUi } from './client';
export type { AnswerUiSources, TraceField } from './api.js';
export {
  viewChange,
  viewChart,
  viewEnter,
  viewKey,
  viewPointer,
  viewText,
  type PointerPhase,
} from './view-input.js';
export type {
  AnswerUiBindingOptions,
  AnswerUiEvent,
  AnswerUiSource,
  AnswerUiSnapshot,
  AnswerUiActions,
  WorkerPolicy,
} from './binding.js';
import {
  createWorkerPool as makePool,
  type WorkerPool as InternalPool,
} from './pool';
import { readLive } from './live';
import { prepareWorker } from './spawn';
import { warm } from './wasm';
import { publicProgram, validateFrame as validate } from './protocol';
import type {
  AnswerUiHandle,
  AnswerUiHandleOptions,
  PoolOptions,
  WorkerPool,
  Frame,
  StreamEvent,
} from './api.js';
export type {
  AnswerUiHandle,
  AnswerUiError,
  InputRejection,
  InputValue,
  TextEdit,
  NodeId,
  AnswerUiNode,
  ViewItem,
  AnswerUiHandleOptions,
  AnswerUiPhase,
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
 * Start loading the guest engine and its worker, so the first answer does
 * not wait for them. Call it when an answer is expected. It can be called more
 * than once, and a failure is left for the answer itself to report.
 */
export function prepareAnswerUi(options: { compact?: boolean } = {}): void {
  void warm(options.compact ? 'compact' : 'shared').catch(() => undefined);
  prepareWorker();
}

/** Start an isolated answer. Workers are dedicated unless a pool is supplied. */
export function createAnswerUi(options: AnswerUiHandleOptions): AnswerUiHandle {
  const pool = options.pool ? pools.get(options.pool) : undefined;
  if (options.pool && !pool) throw Error('Invalid or disposed worker pool');
  const session = startAnswerUi(options.onFrame, options.onError, {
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
export function readAnswerUiStream(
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
