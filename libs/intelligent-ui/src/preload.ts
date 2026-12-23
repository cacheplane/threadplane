import type { AnswerBindingOptions } from './binding.js';

/**
 * What a chat registration calls when chat hands it its first block that
 * can still run: the fence has opened and the source is only starting to
 * arrive. It starts, side by side, every download the first frame waits
 * for: the compiler, the runtime and the guest engine. The registration
 * starts the renderer at the same moment. Without it they load one after
 * another, each only when the one before has arrived, and on a real network
 * the first block of a page is late by those round trips.
 *
 * It runs once for a registration and only in a browser. Every import is
 * dynamic and every failure is left for the block to report: a block loads
 * what is missing again when it starts.
 *
 * A registration must not share a statically loaded module with the
 * renderer it defers, or a bundler that splits by file puts the renderer in
 * the first download. So this module imports nothing but types.
 *
 * @internal
 */
export function createPreload(
  options: AnswerBindingOptions | undefined
): () => void {
  let started = false;
  return () => {
    if (started || typeof window === 'undefined') return;
    started = true;
    const quiet = () => undefined;
    void import('./part-feed.js')
      .then((feed) => feed.preloadCompiler())
      .catch(quiet);
    void (options?.loadRuntime ? options.loadRuntime() : import('./index.js'))
      .then((runtime) =>
        runtime.prepareAnswers?.({ compact: !!options?.compact })
      )
      .catch(quiet);
  };
}

/**
 * The worker policy of a chat registration that names none. See
 * `WorkerPolicy`.
 *
 * @internal
 */
export const CHAT_WORKERS = 'managed' as const;

/**
 * The binding options of a chat registration: the application's, with the
 * registration's worker policy when the application chose none. An explicit
 * `pool` is the application's choice and is left alone.
 *
 * @internal
 */
export function chatOptions(
  options: AnswerBindingOptions | undefined
): AnswerBindingOptions {
  return options?.workers || options?.pool
    ? options
    : { ...options, workers: CHAT_WORKERS };
}
