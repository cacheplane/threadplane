import type {
  AnswerUiHandle,
  InputValue,
  Program,
  StreamEvent,
  WorkerPool,
  AnswerUiSnapshot,
} from './api.js';
import type {
  createAnswerUi,
  createWorkerPool,
  prepareAnswerUi,
  readAnswerUiStream,
} from './index.js';
export type { AnswerUiSnapshot } from './api.js';
import { LoadError, loadFile } from './part-feed.js';
import { reportFailure, reportRefusal, reportRuntime } from './runtime-report.js';

/**
 * An NDJSON endpoint, a fresh response per attempt, trusted compiler output,
 * or a feed that delivers programs as objects. A feed's `open` is called once
 * per attempt. It resolves after its `done` event and rejects on failure or
 * when the signal aborts. Programs are validated on install whatever the
 * variant.
 */
export type AnswerUiSource =
  | string
  | ((signal: AbortSignal) => Response | Promise<Response>)
  | readonly Program[]
  | {
      readonly open: (
        receive: (event: StreamEvent) => void,
        signal: AbortSignal
      ) => Promise<void>;
    };
/**
 * How a block holds the worker its guest runs in.
 *
 * - `'always'`: one dedicated worker for as long as the block is mounted,
 *   on screen or not. Scrolling never releases it, so every block costs its
 *   worker's memory. Only a page in a background tab releases it, after
 *   about 400 ms, and restores the same state on return.
 * - `'managed'`: one dedicated worker while the block is on screen or has
 *   something to draw. A block draws wherever it mounts, so a restored
 *   transcript shows every block. About 400 ms after it left the screen,
 *   or drew off screen, its guest state is saved in memory and the worker
 *   is released. Returning, an edit, or more of a streaming block restores
 *   the same state in a new worker, which takes a few tens of milliseconds.
 * - `'visible'`: like `'managed'`, but defer the first worker and offscreen
 *   revisions until the block comes into view. Use for long transcripts
 *   when a placeholder is acceptable while scrolling.
 * - `'pooled'`: blocks share a small pool of workers (two) and give their
 *   place up while off screen, as `'managed'` does. Restoring is the
 *   fastest and memory the lowest, but blocks in a pool share a failure
 *   boundary: when a worker is lost, the block that was running fails and
 *   its neighbors are restored once from their last saved state.
 *
 * `'visible'`, `'managed'` and `'pooled'` need a visibility target. The ready-made
 * components watch their own element. A headless binding passes `target`.
 */
export type WorkerPolicy = 'always' | 'managed' | 'visible' | 'pooled';

type Failure = NonNullable<AnswerUiSnapshot['error']>['code'];

/** One binding attempt. Elapsed milliseconds start again on retry. */
export type AnswerUiEvent = { readonly elapsedMs: number } & (
  | { readonly type: 'start' | 'first-frame' | 'ready' | 'suspended' | 'restoring' | 'disposed' }
  | { readonly type: 'error'; readonly code: Failure }
);

// Custom runtime loaders can cross a version boundary. Never forward their
// error objects, messages, or strings outside the public failure vocabulary.
const failures = new Set<Failure>([
  'runtime-unavailable', 'invalid-program', 'worker-failed', 'timeout',
  'invalid-reply', 'restore-failed', 'guest-failed', 'host-failed',
  'source-refused', 'source-failed',
]);

function observe(observer: Pick<AnswerUiBindingOptions, 'onEvent'>) {
  const began = performance.now();
  return (type: AnswerUiEvent['type'], failure?: Failure) => {
    // Capture the listener before queuing. A render can replace it before delivery.
    const listener = observer.onEvent;
    if (!listener) return;
    const elapsedMs = Math.max(0, Math.round(performance.now() - began));
    const event: AnswerUiEvent = type === 'error'
      ? { type, elapsedMs, code: failure && failures.has(failure) ? failure : 'host-failed' }
      : { type, elapsedMs };
    // A listener cannot interrupt a frame, rollback or worker cleanup.
    queueMicrotask(async () => {
      try {
        await listener(event);
      } catch {
        // Observations are optional.
      }
    });
  };
}

/** Controls how a block loads its runtime, manages workers and recovers from a failed load. */
export type AnswerUiBindingOptions = {
  /**
   * The worker policy. Left out, a block is `'managed'` when it has a
   * `target` and `'always'` when it has none.
   */
  workers?: WorkerPolicy;
  /**
   * Optional local lifecycle events with elapsed time and bounded failure
   * codes. No IDs, URLs, program text, frames or control values. Events
   * arrive in microtasks, including a final disposed event on teardown.
   */
  onEvent?: (event: AnswerUiEvent) => void;
  /**
   * The element whose visibility suspends and restores the guest, or a
   * function that returns it when the block starts. Ignored by `'always'`.
   */
  target?: Element | (() => Element | null | undefined);
  /**
   * Supply a native ESM loader when the runtime is served from a static
   * directory. It can be called more than once and must resolve to the same
   * module each time. `'pooled'` needs the module's `createWorkerPool`;
   * without it the block gets a dedicated worker.
   */
  loadRuntime?: () => Promise<{
    createAnswerUi: typeof createAnswerUi;
    readAnswerUiStream: typeof readAnswerUiStream;
    createWorkerPool?: typeof createWorkerPool;
    prepareAnswerUi?: typeof prepareAnswerUi;
  }>;
  /**
   * What the Reload button of a ready-made block does. It is shown in place
   * of Retry when the compiler, the runtime or the renderer failed to load,
   * because browsers remember that until the page is loaded again. Left out,
   * it is `location.reload()`. Supply it when the page is not yours to
   * reload, or has something to save first.
   */
  onReload?: () => void;
} & (
  | { pool: WorkerPool; compact?: never }
  | { pool?: never; compact?: boolean }
);
type LoadedRuntime = Awaited<
  ReturnType<NonNullable<AnswerUiBindingOptions['loadRuntime']>>
>;
// One pool for each loaded runtime and memory mode. Its workers retire by
// themselves ten seconds after the last block has left them.
const shared = new WeakMap<object, Map<boolean, WorkerPool>>();
function sharedPool(runtime: LoadedRuntime, compact: boolean) {
  if (!runtime.createWorkerPool) return undefined;
  let pools = shared.get(runtime);
  if (!pools) shared.set(runtime, (pools = new Map()));
  let pool = pools.get(compact);
  if (!pool) pools.set(compact, (pool = runtime.createWorkerPool({ compact })));
  return pool;
}
/**
 * What the Reload button of a ready-made block does.
 *
 * @internal
 */
export function reloadPage(options: AnswerUiBindingOptions | undefined) {
  if (options?.onReload) options.onReload();
  else location.reload();
}
/**
 * The options of a ready-made block: under a policy that follows
 * visibility, a block without a target watches its own element.
 *
 * @internal
 */
export function watchOwn(
  options: AnswerUiBindingOptions | undefined,
  own: () => Element | null | undefined
): AnswerUiBindingOptions | undefined {
  return (options?.workers === 'managed' || options?.workers === 'visible' || options?.workers === 'pooled') &&
    !options.target
    ? { ...options, target: own }
    : options;
}

/** Actions for sending control input to a running block or retrying it with fresh state. */
export interface AnswerUiActions {
  readonly input: AnswerUiHandle['input'];
  /** Start again with a new stream and fresh guest state. */
  readonly retry: () => void;
}
export const idle: AnswerUiSnapshot = {
  frame: null,
  phase: 'idle',
  status: 'idle',
  rejection: null,
  error: null,
};

/** One mounted consumer. A new attempt owns its own stream, guest and callbacks. */
export function createAnswerUiStore(
  source: AnswerUiSource | null,
  options: AnswerUiBindingOptions = {}
) {
  let state = idle;
  let mounted = false;
  const observer = { onEvent: options.onEvent };
  let current: { controller: AbortController; answer?: AnswerUiHandle; emit: ReturnType<typeof observe> } | undefined;
  // A rejection lasts until the frame that answers the next edit. The ticks
  // of a clock and more of the answer do not take it away.
  let edited = false;
  const listeners = new Set<() => void>();
  function update(patch: Partial<AnswerUiSnapshot>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  function close(failure?: Failure) {
    const old = current;
    current = undefined;
    edited = false;
    old?.controller.abort();
    old?.answer?.dispose();
    if (failure !== undefined) old?.emit('error', failure);
    old?.emit('disposed');
  }
  async function run(source: AnswerUiSource, controller: AbortController) {
    const { signal } = controller;
    const emit = current?.emit;
    let stage: 'worker-failed' | 'source-failed' = 'worker-failed';
    // What the answer was given, by which a failure is told once.
    const given: Program[] = [];
    function fail(error: NonNullable<AnswerUiSnapshot['error']>) {
      if (signal.aborted) return;
      close(error.code);
      // Force uncontrolled drafts back to their last acknowledged values.
      const frame = state.frame;
      update({
        status: 'error',
        phase: 'disposed',
        error,
        rejection: null,
        frame: frame && {
          ...frame,
          nodes: frame.nodes.map((node) =>
            node.type === 'slider' ||
            node.type === 'select' ||
            node.type === 'toggle'
              ? { ...node }
              : node
          ),
        },
      });
    }
    try {
      // Strict Mode can immediately clean up the first effect.
      await Promise.resolve();
      if (signal.aborted) return;
      const runtime = await loadFile<LoadedRuntime>(
        () =>
          options.loadRuntime ? options.loadRuntime() : import('./index.js'),
        signal,
        (reason) => reportRuntime('the runtime module (index.js)', reason)
      );
      if (signal.aborted) return;
      const pool =
        options.pool ??
        (options.workers === 'pooled'
          ? sharedPool(runtime, !!options.compact)
          : undefined);
      const target =
        options.workers === 'always'
          ? undefined
          : typeof options.target === 'function'
          ? options.target() ?? undefined
          : options.target;
      const answer = runtime.createAnswerUi({
        ...(pool ? { pool } : { compact: options.compact }),
        target,
        // A block is drawn where it mounts. Only its worker follows the screen.
        drawOffscreen:
          options.workers === 'managed' || options.workers === 'pooled',
        onFrame(frame) {
          if (signal.aborted) return;
          if (!state.frame) emit?.('first-frame');
          const answersEdit = edited;
          edited = false;
          update({
            // A no-op can return the identical frame. Let observers finish
            // that edit now, before the next animation frame arrives.
            frame: answersEdit && frame === state.frame ? { ...frame } : frame,
            rejection: answersEdit ? null : state.rejection,
            status: state.status === 'ready' ? 'ready' : 'streaming',
          });
        },
        onPhase(phase) {
          if (signal.aborted) return;
          if (phase === 'suspended' || phase === 'restoring') emit?.(phase);
          update({ phase });
        },
        onInputRejected(rejection) {
          if (signal.aborted) return;
          edited = false;
          update({ rejection });
        },
        onError(error) {
          if (!signal.aborted) reportFailure(error, given);
          fail(error);
        },
      });
      if (signal.aborted || !current) return answer.dispose();
      current.answer = answer;
      stage = 'source-failed';
      let revision = 0;
      const receive = (event: StreamEvent) => {
        if (signal.aborted) return;
        if (event.type === 'program') {
          given.push(event.program);
          answer.install(event.program);
        }
        if (event.type === 'done') revision = event.revision;
        if (event.type === 'error') throw Error('Stream failed');
      };
      if (typeof source === 'string' || typeof source === 'function') {
        const response = await (typeof source === 'string'
          ? fetch(source, { signal })
          : source(signal));
        if (signal.aborted || !response.ok || !response.body) {
          await response.body?.cancel();
          throw Error('Unavailable response');
        }
        await runtime.readAnswerUiStream(response.body, receive, signal);
      } else if ('open' in source) {
        // Programs arrive as objects. A feed that swallows a throw from
        // receive still fails this attempt.
        let failed = false;
        await source.open((event) => {
          try {
            receive(event);
          } catch (error) {
            failed = true;
            throw error;
          }
        }, signal);
        if (failed) throw Error('Stream failed');
      } else {
        for (const program of source) {
          if (signal.aborted) return;
          given.push(program);
          answer.install(program);
          revision = program.revision;
        }
      }
      if (signal.aborted) return;
      if (!revision) throw Error('Empty answer');
      await answer.whenFrame(revision);
      if (!signal.aborted) {
        emit?.('ready');
        update({ status: 'ready' });
      }
    } catch (error) {
      if (signal.aborted) return;
      const loading = error instanceof LoadError;
      // Every file is there, so this is a mistake in the options, such as a
      // pool that is disposed. Nobody but the developer can mend it.
      if (!loading && stage === 'worker-failed')
        console.error('@threadplane/answer-ui:', error);
      // A function reads its source again, and may find a corrected one.
      const refused = reportRefusal(error) && typeof source !== 'function';
      fail({
        code: loading ? error.code : refused ? 'source-refused' : stage,
        revision: state.frame?.revision ?? 0,
      });
    }
  }
  function retry() {
    if (!mounted || source === null) return;
    close();
    const controller = new AbortController();
    current = { controller, emit: observe(observer) };
    current.emit('start');
    update({ ...idle, status: 'loading' });
    void run(source, controller);
  }
  return {
    getSnapshot: () => state,
    setOnEvent(listener: AnswerUiBindingOptions['onEvent']) {
      observer.onEvent = listener;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      mounted = true;
      retry();
      return () => {
        mounted = false;
        close();
      };
    },
    input(index: number, value: InputValue) {
      if (!current?.answer) return state.frame;
      edited = true;
      current.answer.input(index, value);
      return state.frame;
    },
    retry,
  };
}
