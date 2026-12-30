import type { AnswerUiSource } from './binding.js';
import type { ControlBinding } from './settings.js';
import type { AnswerUiPart, StreamEvent } from './api.js';
export type { AnswerUiPart } from './api.js';
import { createBlockLines } from './block-lines';
import { countdown, limits } from './clock';
import { reportCompiler } from './runtime-report.js';
// For the message sources, so that one module knows what the page was told.
export { reportCompiler };

// The compiler carries the parser. Load it when a block is first opened, so
// a transcript with no authorized block never pays for it. The package build
// points this import at the packaged compiler entry.
const loadCompiler = () => import('./page-compiler');
let review: Awaited<ReturnType<typeof loadCompiler>>['authoredControls'] | undefined;

/** @internal Never starts an import. The feed has loaded the compiler by the ready frame. */
export const authoredControlsFor = (source: string, binding: ControlBinding) => review?.(source, binding);
/**
 * Start loading the compiler ahead of the first `open`.
 *
 * @internal
 */
export const preloadCompiler = (): Promise<unknown> => loadCompiler();

/**
 * One of this package's own files is not there.
 *
 * - `runtime-unavailable`: its import failed. Browsers remember that for as
 *   long as the page is open, so another attempt fails without a request.
 * - `timeout`: it is still on its way. Another attempt joins the same import.
 *
 * @internal
 */
export class LoadError extends Error {
  constructor(
    readonly code: 'runtime-unavailable' | 'timeout',
    cause?: unknown
  ) {
    super('Interactive UI could not load', { cause });
  }
}

/**
 * Wait for an import of this package no longer than `limits.loadMs`. It
 * rejects with a `LoadError` and nothing else, and has `report` name the file
 * unless the block that asked for it is gone.
 *
 * @internal
 */
export async function loadFile<T>(
  load: () => Promise<T>,
  signal: AbortSignal,
  report: (reason: unknown) => void
): Promise<T> {
  let stop: (() => void) | undefined;
  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, reject) => {
        stop = countdown(limits.loadMs, () => reject(new LoadError('timeout')));
      }),
    ]);
  } catch (error) {
    const failed =
      error instanceof LoadError
        ? error
        : new LoadError('runtime-unavailable', error);
    if (!signal.aborted) report(failed.cause ?? failed.code);
    throw failed;
  } finally {
    stop?.();
  }
}


/**
 * What an owner remembers about the block it holds.
 *
 * @internal
 */
export interface PartOwnership {
  /** Changes when the owner must start again from the new block. */
  readonly generation: number;
  readonly row: string | undefined;
  readonly last: AnswerUiPart;
  readonly longest: string;
  /** The source the block closed with, once it has. */
  readonly settled: string | undefined;
  readonly failed: boolean;
}

/**
 * Decide whether a snapshot is more of the block an owner holds or another
 * block. `part.key` is unique only within one message, so a component that
 * is handed a block of another message under the same key must not keep the
 * guest it has. The row tells messages apart. The source tells blocks apart
 * when no row was given, much as a message's own tracker does for an epoch: a
 * block may grow, be replayed from a prefix, and close; it may not change, and
 * a closed block may not grow. One rule is stricter here. The tracker lets a
 * block close with any prefix of what it streamed. Here it may lose its last
 * line at most, and with less it is another block, under the same key.
 *
 * @internal
 */
export function ownPart(
  held: PartOwnership | undefined,
  part: AnswerUiPart,
  row?: string
): PartOwnership {
  if (held && held.last === part && held.row === row) return held;
  const settles = part.phase === 'closed' || part.phase === 'complete';
  const failed = part.phase === 'incomplete' && part.reason !== 'limit';
  const same =
    held &&
    held.row === row &&
    held.last.key === part.key &&
    (held.failed
      ? part.source === held.last.source
      : held.settled !== undefined
      ? settles
        ? part.source === held.settled
        : held.longest.startsWith(part.source)
      : settles
      ? // A feed pushes whole lines, so a block may close without the last,
        // withheld line of what it streamed, and nothing more.
        part.source.startsWith(held.longest) ||
        (held.longest.startsWith(part.source) &&
          held.longest.indexOf('\n', part.source.length + 1) === -1)
      : held.longest.startsWith(part.source) ||
        part.source.startsWith(held.longest));
  if (!held || !same)
    return {
      generation: held ? held.generation + 1 : 0,
      row,
      last: part,
      longest: part.source,
      settled: settles ? part.source : undefined,
      failed,
    };
  return {
    generation: held.generation,
    row,
    last: part,
    longest:
      part.source.length > held.longest.length ? part.source : held.longest,
    settled: held.settled ?? (settles ? part.source : undefined),
    failed: held.failed || failed,
  };
}

/** Compiles one block of a message from the snapshots a renderer already holds. */
export interface PartFeed {
  /**
   * Call with each new snapshot of the same block. Throws for a part of
   * another epoch or index: a new epoch needs a new feed.
   */
  update(part: AnswerUiPart): void;
  /**
   * Each `open` starts a fresh region compiler over the current source and
   * then follows later updates, so Retry and a Strict Mode remount both work
   * and neither makes a request.
   */
  readonly source: Extract<AnswerUiSource, { readonly open: unknown }>;
  /** Fails every open reader and drops the source. Later updates are ignored. */
  dispose(): void;
}

/**
 * One feed per interactive block. It pushes whole lines only and each line
 * once. While the source is shorter than what was pushed it waits, because
 * the Markdown parser briefly withholds a line that may close the fence. The
 * region is finished when the block is `closed` or `complete`, `done` is
 * emitted when it is `complete`, and an `incomplete` block fails. A block
 * that is `incomplete` only because it is over a limit is not failed: its
 * readers wait, and go on from where they were if it becomes valid again.
 * Importing this function does not load the compiler. The first `open` does.
 */
export function createPartFeed(): PartFeed {
  let current: AnswerUiPart | undefined;
  let disposed = false;
  const readers = new Set<{ step(): void; fail(error: unknown): void }>();
  // Over a limit. The block keeps its key and can come back.
  const held = () =>
    current?.phase === 'incomplete' && current.reason === 'limit';
  // Resolves when the block is no longer over a limit.
  function released(signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      function settle(error?: { reason: unknown }) {
        if (!readers.delete(waiter)) return;
        signal.removeEventListener('abort', abort);
        if (error) reject(error.reason);
        else resolve();
      }
      function abort() {
        settle({ reason: signal.reason });
      }
      const waiter = {
        fail: (reason: unknown) => settle({ reason }),
        step() {
          if (!held()) settle();
        },
      };
      readers.add(waiter);
      signal.addEventListener('abort', abort, { once: true });
    });
  }
  return {
    update(part) {
      if (disposed) return;
      if (
        current &&
        (part.epoch !== current.epoch || part.index !== current.index)
      )
        throw Error('Interactive part belongs to another epoch or block');
      current = part;
      for (const reader of [...readers]) reader.step();
    },
    source: {
      async open(receive: (event: StreamEvent) => void, signal: AbortSignal) {
        const check = () => {
          signal.throwIfAborted();
          if (disposed) throw Error('Part feed is disposed');
          // Nothing to compile. Do not load or start a compiler for it.
          if (current?.phase === 'incomplete' && !held())
            throw Error('Interactive block is incomplete');
        };
        check();
        // Nothing to compile yet either. Wait without loading a compiler.
        while (held()) {
          await released(signal);
          check();
        }
        const { createCompiler, authoredControls } = await loadFile(
          loadCompiler,
          signal,
          reportCompiler
        );
        check();
        review = authoredControls;
        return new Promise<void>((resolve, reject) => {
          let lines: ReturnType<typeof createBlockLines>;
          let revision = 0;
          const compiler = createCompiler((program) => {
            revision = program.revision;
            try {
              receive({ type: 'program', program });
            } catch (reason) {
              // The reader's own mistake. The compiler refused nothing, so the
              // error that stops it is not the one the reader gets.
              settle({ reason });
              throw Error('The reader stopped');
            }
          });
          function settle(error?: { reason: unknown }) {
            if (!readers.delete(reader)) return;
            signal.removeEventListener('abort', abort);
            if (error) reject(error.reason);
            else resolve();
          }
          function abort() {
            settle({ reason: signal.reason });
          }
          const reader = {
            fail: (reason: unknown) => settle({ reason }),
            step() {
              if (!current || !readers.has(reader)) return;
              const { source, phase } = current;
              // Keep what was pushed and wait for the block to come back.
              if (held()) return;
              try {
                if (phase === 'incomplete')
                  throw Error('Interactive block is incomplete');
                lines.update(source, phase !== 'streaming');
                if (lines.finished && !revision)
                  throw Error('Missing interactive block');
                if (lines.finished && phase === 'complete') {
                  receive({ type: 'done', revision });
                  settle();
                }
              } catch (reason) {
                settle({ reason });
              }
            },
          };
          readers.add(reader);
          signal.addEventListener('abort', abort, { once: true });
          try {
            lines = createBlockLines(compiler);
          } catch (reason) {
            return settle({ reason });
          }
          reader.step();
        });
      },
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      current = undefined;
      for (const reader of [...readers])
        reader.fail(Error('Part feed is disposed'));
    },
  };
}
