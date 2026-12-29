import {
  computed,
  effect,
  inject,
  isSignal,
  PLATFORM_ID,
  signal,
  untracked,
  type Signal,
} from '@angular/core';
import {
  createAnswerUiStore,
  idle,
  type AnswerUiBindingOptions,
  type AnswerUiSnapshot,
  type AnswerUiSource,
  type AnswerUiActions,
} from './binding.js';
import {
  createPartFeed,
  ownPart,
  type AnswerUiPart,
  type PartOwnership,
} from './part-feed.js';
export type { AnswerUiPart } from './part-feed.js';
export type {
  AnswerUiBindingOptions,
  AnswerUiSource,
  AnswerUiSnapshot,
  AnswerUiActions,
  WorkerPolicy,
} from './binding.js';

/** Angular signals for the current frame and session state, plus the block's input and retry actions. */
export type AnswerUiSignals = AnswerUiActions & {
  [K in keyof AnswerUiSnapshot]: Signal<AnswerUiSnapshot[K]>;
};

// One store per value of `identity`. The cleanup of the previous one runs
// before the next is made, and with the injector.
function bind<T>(
  identity: () => T,
  open: (value: T) => { source: AnswerUiSource | null; release?: () => void },
  options: AnswerUiBindingOptions | (() => AnswerUiBindingOptions)
): AnswerUiSignals {
  const state = signal(idle);
  let active: AnswerUiActions | undefined;
  if (inject(PLATFORM_ID) === 'browser') {
    effect((onCleanup) => {
      const value = identity();
      untracked(() => {
        const { source, release } = open(value);
        const store = createAnswerUiStore(
          source,
          typeof options === 'function' ? options() : options
        );
        active = store;
        const unsubscribe = store.subscribe(() =>
          state.set(store.getSnapshot())
        );
        state.set(idle);
        const stop = store.start();
        onCleanup(() => {
          active = undefined;
          unsubscribe();
          stop();
          release?.();
        });
      });
    });
  }
  return {
    frame: computed(() => state().frame),
    status: computed(() => state().status),
    phase: computed(() => state().phase),
    error: computed(() => state().error),
    rejection: computed(() => state().rejection),
    input: (index, value) => active?.input(index, value),
    retry: () => active?.retry(),
  };
}

/** Call in an injection context. Changing the source replaces the owned answer. */
export function injectAnswerUi(
  source: AnswerUiSource | null | Signal<AnswerUiSource | null>,
  options: AnswerUiBindingOptions = {}
): AnswerUiSignals {
  return bind(
    () => (isSignal(source) ? source() : source),
    (value) => ({ source: value }),
    options
  );
}

type Owned =
  | { readonly block: number; readonly source?: never }
  | { readonly block?: never; readonly source: AnswerUiSource | null };

/**
 * One owned answer for a block or, when there is no block, for a source. The
 * ready-made component uses this, because its inputs arrive after it is
 * constructed. Options are read when an answer starts.
 *
 * @internal
 */
export function injectBlock(
  part: () => AnswerUiPart | null,
  source: () => AnswerUiSource | null,
  options: AnswerUiBindingOptions | (() => AnswerUiBindingOptions),
  row: () => string | undefined = () => undefined
): AnswerUiSignals {
  // `part.key` is unique only within one message. The row, and whether the
  // source is more of the same block, decide when the owner starts again.
  let held: PartOwnership | undefined;
  let blocks = 0;
  const identity = computed<Owned>(
    () => {
      const block = part();
      if (!block) {
        held = undefined;
        return { source: source() };
      }
      const next = ownPart(held, block, row());
      if (!held || next.generation !== held.generation) blocks++;
      held = next;
      return { block: blocks };
    },
    { equal: (a, b) => a.block === b.block && a.source === b.source }
  );
  let live: { id: number; update(part: AnswerUiPart): void } | undefined;
  const answer = bind(
    identity,
    (owned) => {
      const block = owned.block === undefined ? null : part();
      if (!block || owned.block === undefined)
        return { source: owned.source ?? null };
      const feed = createPartFeed();
      // Seed it here, so the block does not depend on the order of effects.
      feed.update(block);
      const owner = { id: owned.block, update: feed.update };
      live = owner;
      return {
        source: feed.source,
        release() {
          if (live === owner) live = undefined;
          feed.dispose();
        },
      };
    },
    options
  );
  // Later snapshots of the same block. Another block is handled by the owner.
  if (inject(PLATFORM_ID) === 'browser') {
    effect(() => {
      const next = part();
      const owned = identity();
      untracked(() => {
        if (next && live && live.id === owned.block) live.update(next);
      });
    });
  }
  return answer;
}

/** Options of `injectAnswerUiPart`. */
export type AnswerUiPartOptions = AnswerUiBindingOptions & {
  /**
   * The id of the row the block belongs to, or a signal of it. `part.key` is
   * unique only within one message, so pass this whenever one component can
   * be handed blocks of different messages.
   */
  readonly rowId?: string | (() => string | undefined);
};

/**
 * Call in an injection context. Compiles and runs one interactive block from
 * the part a message row already holds, and follows the signal as the block
 * grows. One feed and one guest are owned per block: a new `rowId`, a new
 * `part.key`, or a source that is not more of the same block disposes both
 * and starts from the new block's authored defaults. Nothing here makes a
 * request, including retry.
 */
export function injectAnswerUiPart(
  part: Signal<AnswerUiPart> | AnswerUiPart,
  options: AnswerUiPartOptions = {}
): AnswerUiSignals {
  const { rowId } = options;
  return injectBlock(
    () => (isSignal(part) ? part() : part),
    () => null,
    options,
    () => (typeof rowId === 'function' ? rowId() : rowId)
  );
}
