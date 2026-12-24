import type { AgentDecision, AgentSession, AgentSnapshot, CompleteOutcome } from '@threadplane/core';
import { createMessageContent, type MessageRow } from '@threadplane/content/messages';
import { createDecisionsController, type DecisionsSnapshot } from './tools';

export interface DecisionsSession extends Omit<AgentSession, 'getSnapshot'> {
  getSnapshot(): AgentSnapshot & {
    readonly interrupts: readonly { readonly value?: unknown }[];
  };
}
export type DecisionsToolCatalog = ReturnType<typeof createDecisionsController>['tools'];
export interface DecisionsApplicationSnapshot extends DecisionsSnapshot {
  readonly creation: 'idle' | 'pending' | 'confirmed' | 'unconfirmed';
  readonly rows: readonly MessageRow[];
  /** The thread's model decisions, oldest first, as the session reports them. */
  readonly decisions: readonly AgentDecision[] | undefined;
  readonly busy: boolean;
  readonly canSubmit: boolean;
  readonly outcome: CompleteOutcome | null;
  readonly error: string | null;
}

/** Owns one thread and the client tools its active command runs. */
export function createDecisionsApplication(options: {
  readonly createThread: (signal: AbortSignal) => Promise<string>;
  readonly sessionFactory: (threadId: string, tools: DecisionsToolCatalog) => DecisionsSession;
}) {
  const controller = createDecisionsController();
  const content = createMessageContent();
  const listeners = new Set<() => void>();
  let snapshot: DecisionsApplicationSnapshot = Object.freeze({
    creation: 'idle', rows: Object.freeze([]), ...controller.getSnapshot(), decisions: undefined,
    busy: false, canSubmit: true, outcome: null, error: null,
  });
  let session: DecisionsSession | undefined;
  let release: (() => void) | undefined;
  let operation: AbortController | undefined;
  let disposed = false;
  let disposal: Promise<void> | undefined;
  function blocked() {
    const state = session?.getSnapshot();
    return !!state?.interrupts.length || !!state?.toolCalls.some((tool) =>
      !Object.hasOwn(controller.tools, tool.name) || tool.status === 'pending' || tool.status === 'running'
    // Typed sessions omit unknown tools, but retain their server call references.
    ) || !!state?.messages.some((message) => message.role === 'assistant' &&
      message.toolCallIds?.some((id) => !state.toolCalls.some((call) => call.id === id))
    );
  }
  /** The core session view `Chat` observes: run status from this owner; messages, calls, plan and decisions from the thread. */
  const none = Object.freeze([]) as readonly never[];
  let agentSnapshot: AgentSnapshot = Object.freeze({ status: 'idle', messages: none, toolCalls: none });
  function observeAgent() {
    const state = session?.getSnapshot();
    const status = snapshot.busy ? 'running' : 'idle';
    const messages = state?.messages ?? none, toolCalls = state?.toolCalls ?? none;
    const plan = state?.plan, decisions = state?.decisions;
    const previous = agentSnapshot;
    if (previous.status === status && previous.messages === messages &&
        previous.toolCalls === toolCalls && previous.plan === plan &&
        previous.decisions === decisions) return;
    agentSnapshot = Object.freeze({
      status, messages, toolCalls, ...(plan ? { plan } : {}), ...(decisions ? { decisions } : {}),
    });
  }
  function publish(update: Partial<DecisionsApplicationSnapshot>) {
    if (disposed) return;
    snapshot = Object.freeze({ ...snapshot, ...update });
    observeAgent();
    for (const notify of listeners) notify();
  }
  // #region projection
  function projection() {
    const state = session?.getSnapshot();
    return {
      ...controller.getSnapshot(),
      ...(session && state ? { rows: content.project(state), decisions: state.decisions } : {}),
    };
  }
  // #endregion
  function observe() {
    if (disposed) return;
    publish({ ...projection(), ...(blocked() ? { canSubmit: false } : {}) });
  }
  const releaseTools = controller.subscribe(observe);
  async function submit(text: string) {
    if (disposed || snapshot.busy || !snapshot.canSubmit || !text.trim()) return;
    if (blocked()) { observe(); return; }
    const admitted = new AbortController();
    operation = admitted;
    const current = () => !disposed && operation === admitted && !admitted.signal.aborted;
    publish({ busy: true, canSubmit: false, outcome: null, error: null });
    try {
      if (!current()) return;
      if (!session) {
        publish({ creation: 'pending' });
        if (!current()) return;
        const threadId = await options.createThread(admitted.signal);
        if (!current()) return;
        session = options.sessionFactory(threadId, controller.tools);
        release = session.subscribe(observe);
        publish({ creation: 'confirmed', ...projection() });
      }
      if (!current()) return;
      if (blocked()) {
        publish({ ...projection(), outcome: 'paused', canSubmit: false });
        return;
      }
      const outcome = await session.submit(text, { signal: admitted.signal });
      if (!current()) return;
      publish({
        ...projection(), outcome, canSubmit: outcome === 'success' && !blocked(),
        error: outcome === 'error' ? 'The LangGraph request failed.' : null,
      });
    } catch {
      if (!current()) return;
      publish({ creation: session ? 'confirmed' : 'unconfirmed', outcome: 'error',
        canSubmit: false, error: 'The LangGraph request failed.' });
    } finally {
      if (!disposed && operation === admitted) {
        operation = undefined;
        publish({ busy: false });
      }
    }
  }
  async function stop() {
    if (disposed || !operation) return;
    operation.abort();
    operation = undefined;
    publish({ ...projection(), busy: false, canSubmit: false, outcome: 'aborted',
      creation: session ? 'confirmed' : 'unconfirmed' });
    try { await session?.stop(); } catch { /* Reset is required. */ }
  }
  function dispose(): Promise<void> {
    if (disposal) return disposal;
    disposed = true;
    operation?.abort();
    operation = undefined;
    release?.();
    releaseTools();
    controller.dispose();
    content.dispose();
    listeners.clear();
    disposal = Promise.resolve().then(() => session?.dispose()).then(() => undefined);
    return disposal;
  }
  function subscribe(notify: () => void) {
    if (disposed) return () => undefined;
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  }
  /** This owner as a core session for `Chat`. Admission stays here; `Chat` never disposes it. */
  const agent: AgentSession = Object.freeze({
    getSnapshot: () => agentSnapshot,
    subscribe,
    async submit(text: string) {
      await submit(text);
      return snapshot.outcome ?? 'aborted';
    },
    stop,
    dispose: () => Promise.resolve(),
  });
  return {
    getSnapshot: () => snapshot,
    subscribe,
    agent,
    submit, stop, dispose,
  };
}
