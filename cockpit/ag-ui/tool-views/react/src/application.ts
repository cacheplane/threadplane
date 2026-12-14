import type { Session } from '@threadplane/ag-ui';
import type { CompleteOutcome } from '@threadplane/core';
import {
  captureTurn,
  projectWeatherViews,
  unsupportedSnapshot,
  type WeatherMessageView,
  confirmTranscript,
  type NativeSnapshot,
  type OwnedTurn,
} from './tool-view-policy';

export interface ToolViewsSnapshot {
  readonly threadId: string | null;
  readonly native: NativeSnapshot | undefined;
  readonly views: readonly WeatherMessageView[];
  readonly busy: boolean;
  readonly canSubmit: boolean;
  readonly activity: 'idle' | 'running' | 'replacing';
  readonly outcome: CompleteOutcome | null;
  readonly error: string | null;
  readonly viewGeneration: number;
}

/** Owns lifetime and admission; the native session owns all protocol execution. */
export function createToolViewsApplication(options: {
  readonly sessionFactory: (threadId: string) => Session;
}) {
  type Primary = {
    session: Session;
    threadId: string;
    closed: boolean;
    release?: () => void;
    unsafe: boolean;
    confirmed: NativeSnapshot['transcript'];
    previousRunId?: string;
    turn?: OwnedTurn;
  };
  const listeners = new Set<() => void>(),
    cleanups = new Set<Promise<void>>();
  let primary: Primary | undefined;
  let operation: AbortController | undefined;
  let disposed = false,
    disposal: Promise<void> | undefined;
  let snapshot: ToolViewsSnapshot = Object.freeze({
    threadId: null,
    native: undefined,
    views: Object.freeze([]),
    busy: false,
    canSubmit: true,
    activity: 'idle',
    outcome: null,
    error: null,
    viewGeneration: 0,
  });
  function publish(update: Partial<ToolViewsSnapshot>) {
    if (disposed) return;
    snapshot = Object.freeze({ ...snapshot, ...update });
    for (const notify of listeners) {
      try {
        notify();
      } catch {
        /* A view cannot interrupt native execution or cleanup. */
      }
    }
  }
  function current(selected: Primary) {
    return (
      !disposed &&
      primary === selected &&
      !selected.closed &&
      !operation?.signal.aborted
    );
  }
  function close(selected: Primary) {
    if (selected.closed) return Promise.resolve();
    selected.closed = true;
    try {
      selected.release?.();
    } catch {
      /* Revoked observation cannot prevent native cleanup. */
    }
    const cleanup = Promise.resolve()
      .then(() => selected.session.dispose())
      .then(
        () => undefined,
        () => undefined
      );
    cleanups.add(cleanup);
    void cleanup.then(() => cleanups.delete(cleanup));
    return cleanup;
  }
  function detach() {
    const previous = primary;
    primary = undefined;
    return previous ? close(previous) : Promise.resolve();
  }
  function read(selected: Primary, valid: () => boolean) {
    if (!valid()) return;
    const root = selected.session.getSnapshot();
    if (!valid()) return;
    const blocked = unsupportedSnapshot(root, valid);
    return valid() ? { root, blocked } : undefined;
  }
  function capture(selected: Primary, valid: () => boolean) {
    const state = read(selected, valid);
    if (!state || !valid()) return;
    selected.unsafe ||= state.blocked;
    if (!selected.turn && snapshot.activity === 'running') {
      const turn = captureTurn(
        state.root,
        selected.threadId,
        selected.previousRunId,
        selected.confirmed,
        valid
      );
      if (!valid()) return;
      if (turn) selected.turn = turn;
    }
    const confirmed =
      selected.turn && !selected.unsafe
        ? confirmTranscript(state.root, selected.turn, valid)
        : undefined;
    if (!valid()) return;
    const views = projectWeatherViews(state.root.transcript, valid);
    return valid() ? { native: state.root, views, confirmed } : undefined;
  }
  function observe(selected: Primary) {
    const valid = () => current(selected);
    try {
      const result = capture(selected, valid);
      if (!result || !valid()) return;
      publish({
        native: result.native,
        views: result.views,
        ...(selected.unsafe ? { canSubmit: false } : {}),
      });
    } catch {
      if (valid()) {
        selected.unsafe = true;
        publish({
          canSubmit: false,
          error:
            'The weather result could not be confirmed. Start a new conversation.',
        });
      }
    }
  }
  function install(valid: () => boolean) {
    const threadId = crypto.randomUUID();
    const session = options.sessionFactory(threadId);
    const selected: Primary = {
      session,
      threadId,
      closed: false,
      unsafe: false,
      confirmed: [],
    };
    if (!valid()) {
      void close(selected);
      return;
    }
    primary = selected;
    const release = session.subscribe(() => observe(selected));
    selected.release = release;
    if (selected.closed) release();
    if (!valid() || primary !== selected) {
      void close(selected);
      return;
    }
    return selected;
  }
  function admit(activity: ToolViewsSnapshot['activity'], execution: boolean) {
    const admitted = new AbortController();
    operation = admitted;
    const valid = () =>
      !disposed && operation === admitted && !admitted.signal.aborted;
    publish({
      busy: true,
      canSubmit: false,
      activity,
      ...(execution ? { outcome: null, error: null } : {}),
    });
    return { admitted, valid };
  }
  function finish(admitted: AbortController) {
    if (!disposed && operation === admitted) {
      operation = undefined;
      publish({ busy: false, activity: 'idle' });
    }
  }
  /**
   * One admitted command: a new message, or with `editId` new text for the
   * sent user message of that id, which replaces that turn and all after it.
   * Resolves true once the native session has the command.
   */
  async function execute(text: string, editId?: string): Promise<boolean> {
    if (disposed || snapshot.busy || !snapshot.canSubmit || !text.trim())
      return false;
    const before = primary;
    // An edit names a confirmed user message of the conversation that exists.
    if (
      editId !== undefined &&
      (!before?.session.edit ||
        !before.confirmed.some(
          (message) => message.id === editId && message.role === 'user'
        ))
    )
      return false;
    const initialValid = () =>
      !disposed &&
      !snapshot.busy &&
      snapshot.canSubmit &&
      primary === before &&
      !before?.closed;
    let state: ReturnType<typeof read>;
    try {
      state = before && read(before, initialValid);
    } catch {
      if (initialValid())
        publish({
          canSubmit: false,
          error:
            'The weather session is unavailable. Start a new conversation.',
        });
      return false;
    }
    if (!initialValid()) return false;
    if (before && (before.unsafe || state?.blocked)) {
      publish({ canSubmit: false });
      return false;
    }
    const { admitted, valid } = admit('running', true);
    let started = false;
    try {
      if (!valid()) return started;
      const selected = primary ?? install(valid);
      if (!selected || !valid()) return started;
      publish({ threadId: selected.threadId });
      const ownedValid = () => valid() && current(selected);
      const root = read(selected, ownedValid);
      if (!root || !ownedValid()) return started;
      if (root.blocked || selected.unsafe) {
        selected.unsafe = true;
        publish({ canSubmit: false });
        return started;
      }
      selected.previousRunId = root.root.run?.id;
      selected.turn = undefined;
      if (!ownedValid()) return started;
      const signal = admitted.signal;
      let pending: Promise<CompleteOutcome>;
      if (editId === undefined)
        pending = selected.session.submit(text, { signal });
      else {
        const edit = selected.session.edit;
        // The native messages before the edited one, with the tool calls and
        // results of those turns, are the prefix the new turn must keep.
        const at = selected.confirmed.findIndex(
          (message) => message.id === editId && message.role === 'user'
        );
        if (!edit || at < 0) return started;
        selected.confirmed = selected.confirmed.slice(0, at);
        pending = edit.call(selected.session, editId, text, { signal });
      }
      started = true;
      void pending.catch(() => undefined);
      if (!ownedValid()) return started;
      observe(selected);
      const outcome = await pending;
      if (!ownedValid()) return started;
      const result = capture(selected, ownedValid);
      if (!result || !ownedValid()) return started;
      const safe =
        outcome === 'success' && !!result.confirmed && !selected.unsafe;
      if (safe) selected.confirmed = result.confirmed!;
      publish({
        native: result.native,
        views: result.views,
        outcome,
        canSubmit: safe,
        error: safe
          ? null
          : 'The current weather outcome could not be confirmed. Start a new conversation.',
      });
    } catch {
      if (valid())
        publish({
          canSubmit: false,
          outcome: 'error',
          error: 'The AG-UI request failed. Start a new conversation.',
        });
    } finally {
      finish(admitted);
    }
    return started;
  }
  async function newConversation() {
    if (disposed || snapshot.busy) return;
    const { admitted, valid } = admit('replacing', false);
    const cleanup = detach();
    try {
      if (!valid()) return;
      publish({
        threadId: null,
        native: undefined,
        views: Object.freeze([]),
        outcome: null,
        error: null,
        viewGeneration: snapshot.viewGeneration + 1,
      });
      if (!valid()) return;
      await cleanup;
      if (valid()) publish({ canSubmit: true });
    } finally {
      finish(admitted);
    }
  }
  async function stop() {
    if (disposed || !operation) return;
    operation.abort();
    operation = undefined;
    const selected = primary,
      cleanup = detach();
    publish({
      busy: false,
      activity: 'idle',
      canSubmit: false,
      outcome: 'aborted',
      error: 'The operation stopped. Start a new conversation.',
    });
    try {
      await selected?.session.stop();
    } catch {
      /* Detached work has no publication authority. */
    }
    await cleanup;
  }
  function dispose(): Promise<void> {
    if (disposal) return disposal;
    disposed = true;
    operation?.abort();
    operation = undefined;
    void detach();
    listeners.clear();
    disposal = (async () => {
      do {
        await Promise.resolve();
        await Promise.all([...cleanups]);
      } while (cleanups.size);
    })();
    return disposal;
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      if (disposed) return () => undefined;
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    async submit(text: string) {
      await execute(text);
    },
    /**
     * Replaces the turn of a sent message with new text; false when refused,
     * with nothing sent. The weather cards of the replaced turns go with their
     * messages, since every card is drawn from the native transcript.
     */
    edit: (messageId: string, text: string) => execute(text, messageId),
    newConversation,
    stop,
    dispose,
  };
}
