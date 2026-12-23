'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  createAnswerStore,
  idle,
  type AnswerBindingOptions,
  type AnswerSnapshot,
  type AnswerSource,
  type AnswerActions,
} from './binding.js';
import {
  createPartFeed,
  ownPart,
  type InteractivePart,
  type PartFeed,
} from './part-feed.js';
export type { InteractivePart } from './part-feed.js';
export type {
  AnswerBindingOptions,
  AnswerSource,
  AnswerSnapshot,
  AnswerActions,
  WorkerPolicy,
} from './binding.js';

/** Keep array and function sources stable. Pass null to release the current answer. */
export function useAnswer(
  source: AnswerSource | null,
  options: AnswerBindingOptions = {}
): AnswerSnapshot & AnswerActions {
  const { workers, target, pool, compact, loadRuntime } = options;
  const store = useMemo(
    () =>
      createAnswerStore(source, {
        workers,
        target,
        loadRuntime,
        ...(pool ? { pool } : { compact }),
      }),
    [source, workers, target, loadRuntime, pool, compact]
  );
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => idle
  );
  useEffect(store.start, [store]);
  return { ...snapshot, input: store.input, retry: store.retry };
}

// A feed is single-use once disposed, and Strict Mode runs every effect
// twice. The owner keeps one stable source and makes a new feed on demand.
function createPartOwner() {
  let feed: PartFeed | undefined;
  let last: InteractivePart | undefined;
  function live() {
    if (!feed) {
      feed = createPartFeed();
      if (last) feed.update(last);
    }
    return feed;
  }
  const source: PartFeed['source'] = {
    open: (receive, signal) => live().source.open(receive, signal),
  };
  return {
    source,
    update(part: InteractivePart) {
      last = part;
      live().update(part);
    },
    release() {
      feed?.dispose();
      feed = undefined;
    },
  };
}

/** Options of `usePartAnswer`. */
export type PartAnswerOptions = AnswerBindingOptions & {
  /**
   * The id of the row the block belongs to. `part.key` is unique only within
   * one message, so pass this whenever one mounted component can be handed
   * blocks of different messages: a detail pane, or a list keyed by position.
   */
  readonly rowId?: string;
};

/**
 * Compile and run one interactive block from the part a message row already
 * holds. Pass each new snapshot of the block. One feed and one guest are
 * owned per block: a new `rowId`, a new `part.key`, or a source that is not
 * more of the same block disposes both and starts from the new block's
 * authored defaults. Nothing here makes a request, including retry.
 */
export function usePartAnswer(
  part: InteractivePart,
  options: PartAnswerOptions = {}
): AnswerSnapshot & AnswerActions {
  const { rowId } = options;
  // Derived from the previous render, as React documents for state that
  // follows props. The generation is the owner's identity.
  const [held, hold] = useState(() => ownPart(undefined, part, rowId));
  const owned = ownPart(held, part, rowId);
  if (owned !== held) hold(owned);
  const owner = useMemo(createPartOwner, [owned.generation]);
  useEffect(() => owner.update(part), [owner, part]);
  const answer = useAnswer(owner.source, options);
  // Declared after the answer, so the guest closes before its feed does.
  useEffect(() => owner.release, [owner]);
  return answer;
}
