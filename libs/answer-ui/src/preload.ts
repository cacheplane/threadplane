import type { AnswerUiBindingOptions } from './binding.js';
import type { AnswerUiLabels } from './view/labels.js';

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
  options: AnswerUiBindingOptions | undefined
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
        runtime.prepareAnswerUi?.({ compact: !!options?.compact })
      )
      .catch(quiet);
  };
}

/**
 * What a registration says when the renderer failed to load, and with it the
 * labels and the code of its Reload button. The same strings as
 * `defaultLabels`.
 *
 * @internal
 */
export const UNLOADED =
  'Part of this page did not load. Reload the page to use this interactive block.';
/** @internal */
export const RELOAD = 'Reload page';
/**
 * Bound one wait for the renderer, leaving the browser's import in flight.
 * Keep this aligned with limits.loadMs without loading the renderer's clock.
 * @internal
 */
export function waitForRenderer(expired: () => void): () => void {
  const timer = setTimeout(expired, 30_000);
  return () => clearTimeout(timer);
}

/** @internal */
export function reloadHost(options: AnswerUiBindingOptions | undefined) {
  if (options?.onReload) options.onReload();
  else location.reload();
}

let told = false;
/**
 * Name the renderer in the console, once for the page, when it failed to
 * load. Not in `runtime-report.ts`, which the renderer loads too.
 *
 * @internal
 */
export function reportRenderer(...reason: unknown[]) {
  if (told) return;
  told = true;
  console.error(
    'Threadplane Answer UI: the renderer did not load, so no interactive block can be shown. ' +
      'Check that every file of your build is deployed. ' +
      'An old page asks for files that a new deployment removed.',
    ...reason
  );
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
  options: AnswerUiBindingOptions | undefined
): AnswerUiBindingOptions {
  return options?.workers || options?.pool
    ? options
    : { ...options, workers: CHAT_WORKERS };
}

/**
 * The strings of a registration that chat itself shows, for the slot both
 * chats read: chat creates no renderer for a block that did not finish, nor
 * for one that waits for a click.
 *
 * @internal
 */
export function chatLabels(labels: Partial<AnswerUiLabels> | undefined): {
  labels?: Partial<
    Pick<
      AnswerUiLabels,
      'incomplete' | 'unavailable' | 'retry' | 'waiting' | 'run'
    >
  >;
} {
  if (!labels) return {};
  return {
    labels: Object.fromEntries(
      (
        ['incomplete', 'unavailable', 'retry', 'waiting', 'run'] as const
      ).flatMap((key) =>
        labels[key] === undefined ? [] : [[key, labels[key]]]
      )
    ),
  };
}
