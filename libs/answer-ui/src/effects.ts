import { resourceGraph, type ResourceHandler } from './resource-graph.js';
export type { ResourceHandler } from './resource-graph.js';
import type { AnswerUiPhase, AnswerUiNode, Frame } from './api.js';

/** Runs workflow tasks with timeouts and supports cancellation of both tasks and delays. */
export interface Interpreter {
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  run<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal: AbortSignal,
    timeoutMs: number
  ): Promise<T>;
}

/** Default workflow interpreter using native promises, timers and abort signals. */
export const lightweight: Interpreter = {
  sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const timeout = setTimeout(() => {
        signal.removeEventListener('abort', cancel);
        resolve();
      }, ms);
      function cancel() {
        clearTimeout(timeout);
        reject(signal.reason);
      }
      signal.addEventListener('abort', cancel, { once: true });
    });
  },
  async run(task, signal, timeoutMs) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const stopped = new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => reject(controller.signal.reason),
          { once: true }
        );
      });
      return await Promise.race([task(controller.signal), stopped]);
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  },
};

type Resource = Extract<AnswerUiNode, { type: 'resource' }>;

/** Current resource state, command availability and any receipt from a successful command. */
export interface WorkflowSnapshot<T, R> {
  readonly status: 'idle' | 'loading' | 'ready' | 'failed';
  readonly value?: T;
  readonly failedResource?: string;
  readonly hasCommand: boolean;
  readonly canExecute: boolean;
  readonly command: 'idle' | 'pending' | 'succeeded' | 'failed';
  readonly receipt?: R;
  readonly secondsLeft?: number;
}

/** Binds an answer's named resource and command to host callbacks and a state listener. */
export interface WorkflowOptions<T, R> extends ResourceHandler<T> {
  dependencies?: Readonly<Record<string, ResourceHandler>>;
  resource: string;
  command: string;
  canRun?(value: T): boolean;
  run(value: T, signal: AbortSignal): Promise<R>;
  /** Absolute Unix time in milliseconds, derived from the host receipt. */
  expiresAt?(receipt: R): number;
  onChange(snapshot: WorkflowSnapshot<T, R>): void;
  interpreter?: Interpreter;
  timeoutMs?: number;
}

/** Bind one host capability pair to one answer. Feed only committed frames. */
export function createWorkflow<T, R>(options: WorkflowOptions<T, R>) {
  const engine = options.interpreter ?? lightweight;
  const timeout = options.timeoutMs ?? 10000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 2147483647)
    throw Error('Invalid workflow timeout');
  const lifetime = new AbortController();
  let clock: AbortController | undefined;
  let query: Resource | undefined;
  let timer = false;
  let deadline: number | undefined;
  let state: WorkflowSnapshot<T, R> = {
    status: 'idle',
    hasCommand: false,
    canExecute: false,
    command: 'idle',
  };
  function publish(patch: Partial<WorkflowSnapshot<T, R>>) {
    if (lifetime.signal.aborted) return;
    const next = { ...state, ...patch };
    const canExecute =
      next.hasCommand &&
      next.status === 'ready' &&
      next.command !== 'pending' &&
      deadline === undefined &&
      (options.canRun?.(next.value as T) ?? true);
    state = { ...next, canExecute };
    options.onChange(state);
  }

  const graph = resourceGraph(
    options.resource,
    options,
    options.dependencies ?? {},
    engine,
    timeout,
    () =>
      publish({
        status: 'loading',
        value: undefined,
        failedResource: undefined,
      }),
    (result) =>
      publish(
        // Compared, not tested: an application that compiles this source
        // without strict null checks narrows only on the comparison.
        result.ok === true
          ? {
              status: 'ready',
              value: result.value as T,
              failedResource: undefined,
            }
          : {
              status: 'failed',
              value: undefined,
              failedResource: result.failedResource,
            }
      )
  );
  function refresh(
    name: string | readonly string[] = state.failedResource ?? options.resource
  ) {
    if (!lifetime.signal.aborted) graph.refresh(name);
  }

  // Expiration is enforced even if the timer declaration hasn't arrived yet.
  function syncClock() {
    clock?.abort();
    if (!query || deadline === undefined || lifetime.signal.aborted) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      deadline = undefined;
      publish({
        command: 'idle',
        receipt: undefined,
        secondsLeft: undefined,
        status: 'loading',
      });
      refresh();
      return;
    }
    const seconds = Math.ceil(remaining / 1000);
    clock = new AbortController();
    const { signal } = clock;
    const delay = timer
      ? remaining - (seconds - 1) * 1000
      : Math.min(remaining, 2147483647);
    void engine.sleep(delay, signal).then(
      () => {
        if (!signal.aborted) syncClock();
      },
      () => undefined
    );
    publish({ secondsLeft: timer ? seconds : undefined });
  }

  /** Explicit host gesture only. A submitted command belongs to its original quote. */
  async function execute() {
    if (lifetime.signal.aborted || !state.canExecute) return false;
    const value = state.value as T;
    publish({ command: 'pending', receipt: undefined });
    try {
      const receipt = await engine.run(
        (s) => options.run(value, s),
        lifetime.signal,
        timeout
      );
      if (lifetime.signal.aborted) return false;
      const until = options.expiresAt?.(receipt);
      if (until !== undefined && !Number.isFinite(until))
        throw Error('Invalid expiry');
      deadline = until;
      publish({ command: 'succeeded', receipt });
      syncClock();
      return true;
    } catch {
      if (!lifetime.signal.aborted) publish({ command: 'failed' });
      return false;
    }
  }

  function update(frame: Frame | null, phase: AnswerUiPhase) {
    if (phase === 'disposed') return dispose();
    if (lifetime.signal.aborted) return;
    const nodes = phase === 'active' ? frame?.nodes ?? [] : [];
    const resources = nodes.filter(
      (n): n is Resource => n.type === 'resource' && n.name === options.resource
    );
    const next = resources.length === 1 ? resources[0] : undefined;
    if (!next) {
      if (!query) return;
      query = undefined;
      graph.clear();
      clock?.abort();
      publish({
        status: 'idle',
        failedResource: undefined,
        value: undefined,
        hasCommand: false,
        secondsLeft: undefined,
      });
      return;
    }
    const commands = nodes.filter(
      (n) => n.type === 'command' && n.name === options.command
    );
    const hasCommand =
      commands.length === 1 &&
      commands[0].type === 'command' &&
      commands[0].resource === next.name;
    const showTimer =
      hasCommand &&
      nodes.some((n) => n.type === 'timer' && n.command === options.command);
    const resume = !query;
    query = next;
    // Set the command gate before publishing any new resource state.
    const commandChanged = state.hasCommand !== hasCommand;
    if (commandChanged) state = { ...state, hasCommand };
    const before = state;
    graph.update(nodes);
    if (commandChanged && state === before) publish({});
    if (resume || timer !== showTimer) {
      timer = showTimer;
      syncClock();
    }
  }

  function dispose() {
    lifetime.abort();
    graph.clear();
    clock?.abort();
    query = undefined;
    state = {
      status: 'idle',
      command: 'idle',
      hasCommand: false,
      canExecute: false,
    };
  }
  return {
    update,
    execute,
    /** Clear the receipt after the host has reversed or acknowledged the action. */
    clearReceipt() {
      if (state.command !== 'succeeded') return;
      clock?.abort();
      deadline = undefined;
      publish({
        command: 'idle',
        receipt: undefined,
        secondsLeft: undefined,
        status: 'loading',
      });
      refresh();
    },
    refresh,
    dispose,
    getSnapshot: () => state,
  };
}

/** Synchronous local changes. Each inverse must tolerate a partially applied change. */
export function runCompensated(
  steps: readonly {
    apply(): undefined;
    compensate(): undefined;
  }[]
) {
  const pending: (typeof steps)[number][] = [];
  function undo() {
    const errors: unknown[] = [];
    while (pending.length) {
      try {
        pending.pop()?.compensate();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, 'Incomplete compensation');
  }
  try {
    for (const step of steps) {
      pending.push(step);
      step.apply();
    }
    return undo;
  } catch (cause) {
    try {
      undo();
    } catch (error) {
      throw new AggregateError(
        [cause, error],
        'Action and compensation failed'
      );
    }
    throw cause;
  }
}
