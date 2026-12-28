import type { Message, ToolContract } from '@threadplane/core';
import type {
  LangGraphRunOptions,
  LangGraphSession,
} from '@threadplane/langgraph';
import {
  createAnswerUiSettings,
  type AnswerUiBlockSettings,
  type AnswerUiRendered,
  type AnswerUiSettings,
} from '@threadplane/answer-ui/react/chat';
import type { GenUiMode } from './preference';
import { createProvenance, type Provenance } from './provenance';

/**
 * The part of the canonical graph's state this shell sends. Mirrors `State`
 * in `examples/chat/python/src/graph.py`.
 */
export interface DemoState {
  gen_ui_mode?: string | null;
  /** Where the person left the controls of earlier blocks. Never saved. */
  answer_ui_settings?: AnswerUiBlockSettings[];
  /** Enabled controls in the latest reply, including untouched examples. */
  answer_ui_rendered?: AnswerUiRendered;
}

/** The LangGraph session behind the shell. */
export type DemoSession = LangGraphSession<
  Record<string, ToolContract>,
  DemoState
>;

export interface ShellSnapshot {
  /** What `<Chat session>` gets. A new conversation is a new object. */
  readonly session: DemoSession;
  /** The format the next turn asks for. */
  readonly mode: GenUiMode;
}

export interface Shell {
  getSnapshot(): ShellSnapshot;
  subscribe(notify: () => void): () => void;
  /** Changes what the next turn asks for. Earlier answers are untouched. */
  setMode(mode: GenUiMode): void;
  /** Disposes the conversation and starts an empty one. */
  newConversation(): void;
  /** Sends an A2UI action to the agent as a user turn, as the chat does. */
  sendAction(action: object): void;
  /** The Answer UI authorization. Stable for the life of the shell. */
  accepts(message: Message): boolean;
  /**
   * Where people left the controls of the blocks on screen. The blocks write
   * it and a sent turn reads it. Moving a control sends nothing.
   */
  readonly settings: AnswerUiSettings;
  dispose(): void;
}

/**
 * `options` with the preference added to the run's metadata, where the graph
 * reads it for a run that sends no input state. Metadata belongs to that one
 * run; the server keeps `config.configurable` on the thread.
 */
function withPreference(
  options: LangGraphRunOptions | undefined,
  preference: Pick<DemoState, 'answer_ui_settings' | 'answer_ui_rendered'> & {
    readonly gen_ui_mode: GenUiMode;
  }
): LangGraphRunOptions {
  return { ...options, metadata: { ...options?.metadata, ...preference } };
}

/**
 * The session the shell hands to chat: `inner`, with every command that
 * sends a prompt carrying the current preference and telling the provenance
 * ledger which turn is open. Every other member is the inner session's own.
 *
 * - `submit` adds the preference to the run's input state.
 * - `regenerate` and `edit`, when the inner session has them, restart a turn
 *   from the checkpoint saved before its prompt and resend only text. That
 *   checkpoint holds an earlier turn's preference, or none, so these send
 *   the current one as the run's metadata. The answer is produced in the
 *   format chosen now, as the next submitted turn would be.
 *
 * A run with no message (`submit(null)`) passes through untouched: it
 * continues the thread from its saved state.
 */
export function withSubmitState(
  inner: DemoSession,
  readMode: () => GenUiMode,
  provenance: Provenance,
  settings: AnswerUiSettings
): DemoSession {
  /**
   * What a turn carries: the format, and the controls. Empty says none were
   * used. `target` is the message regenerated or edited.
   */
  function preference(mode: GenUiMode, target?: string) {
    const { messages } = inner.getSnapshot();
    const turn = { messages, target };
    return {
      gen_ui_mode: mode,
      // Read the preceding reply before read() counts the new send.
      answer_ui_rendered:
        mode === 'answer-ui' ? settings.rendered?.(turn) : undefined,
      answer_ui_settings: settings.read(turn),
    };
  }
  /** Opens a turn in `mode`, starts its run, and ends the turn with the run. */
  function turn<T>(mode: GenUiMode, start: () => Promise<T>): Promise<T> {
    const end = provenance.turnSubmitted(
      mode,
      inner.getSnapshot().messages.map((message) => message.id)
    );
    let run: Promise<T>;
    try {
      run = start();
    } catch (error) {
      end();
      throw error;
    }
    return run.finally(end);
  }
  const submit: DemoSession['submit'] = (input, options) => {
    if (input == null) return inner.submit(input, options);
    const mode = readMode();
    const given = typeof input === 'string' ? { message: input } : input;
    return turn(mode, () =>
      inner.submit(
        { ...given, state: { ...given.state, ...preference(mode) } },
        options
      )
    );
  };
  // The session's own commands, called on the session.
  const { regenerate: again, edit: change } = inner;
  const regenerate: DemoSession['regenerate'] =
    again &&
    ((messageId, options) => {
      const mode = readMode();
      return turn(mode, () =>
        again.call(
          inner,
          messageId,
          withPreference(options, preference(mode, messageId))
        )
      );
    });
  const edit: DemoSession['edit'] =
    change &&
    ((messageId, content, options) => {
      const mode = readMode();
      return turn(mode, () =>
        change.call(
          inner,
          messageId,
          content,
          withPreference(options, preference(mode, messageId))
        )
      );
    });
  // Own members are copied with their descriptors so getters such as
  // `threadId` keep reading the inner session. A session that cannot
  // regenerate or edit keeps not offering them.
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(inner),
      submit: { value: submit, enumerable: true },
      ...(regenerate && {
        regenerate: { value: regenerate, enumerable: true },
      }),
      ...(edit && { edit: { value: edit, enumerable: true } }),
    }
  ) as DemoSession;
}

export function createShell(options: {
  /** Creates the session of one conversation. Called once per conversation. */
  readonly open: (context: {
    readonly threadId: string | null;
    readonly onThreadId: (threadId: string) => void;
  }) => DemoSession;
  /** The conversation to restore, when the page was opened on one. */
  readonly threadId: string | null;
  readonly mode: GenUiMode;
  /** The conversation's thread: its id once it exists, null for a new one. */
  readonly onThreadChange?: (threadId: string | null) => void;
  readonly onModeChange?: (mode: GenUiMode) => void;
}): Shell {
  const provenance = createProvenance();
  const settings = createAnswerUiSettings();
  const listeners = new Set<() => void>();
  let mode = options.mode;
  let disposed = false;
  let inner: DemoSession;
  let snapshot: ShellSnapshot;

  function start(threadId: string | null): void {
    provenance.sessionStarted();
    const opened = options.open({
      threadId,
      onThreadId: (id) => {
        if (!disposed && inner === opened) options.onThreadChange?.(id);
      },
    });
    inner = opened;
    snapshot = Object.freeze({
      session: withSubmitState(opened, () => mode, provenance, settings),
      mode,
    });
  }
  function publish(next: ShellSnapshot): void {
    snapshot = Object.freeze(next);
    for (const notify of [...listeners]) notify();
  }
  function close(session: DemoSession): void {
    // A conversation that is leaving the page owes nobody an answer.
    void Promise.resolve()
      .then(() => session.dispose())
      .catch(() => undefined);
  }

  start(options.threadId);

  return {
    getSnapshot: () => snapshot,
    subscribe(notify) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    setMode(next) {
      if (disposed || next === mode) return;
      mode = next;
      options.onModeChange?.(next);
      publish({ ...snapshot, mode });
    },
    newConversation() {
      if (disposed) return;
      const previous = inner;
      start(null);
      options.onThreadChange?.(null);
      close(previous);
      publish(snapshot);
    },
    sendAction(action) {
      if (disposed) return;
      snapshot.session
        .submit({ message: JSON.stringify(action) })
        .catch(() => undefined);
    },
    accepts: (message) =>
      provenance.accepts(message, () => inner.getSnapshot().messages),
    settings,
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      close(inner);
    },
  };
}
