import type { AnswerSource } from './binding.js';
import type { StreamEvent } from './api.js';

// The compiler carries the parser. Load it when a block is first opened, so
// a transcript with no authorized block never pays for it. The package build
// points this import at the packaged compiler entry.
const loadCompiler = () => import('./compiler-api');
/**
 * Start loading the compiler ahead of the first `open`.
 *
 * @internal
 */
export const preloadCompiler = (): Promise<unknown> => loadCompiler();

/**
 * One interactive block of a message. Structurally the `InteractivePart` of
 * `@threadplane/content/messages`, declared here so the declarations of this
 * package do not need that package installed.
 */
export interface InteractivePart {
  readonly type: 'interactive';
  /** `${index}:${epoch}`. One feed and one guest per key. */
  readonly key: string;
  readonly index: number;
  readonly position: number;
  /** Bumps when the block's source is replaced rather than extended. */
  readonly epoch: number;
  /** Untrusted input for the compiler. Never evaluated by the host. */
  readonly source: string;
  readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
  readonly reason?: 'unclosed' | 'limit' | 'delivery';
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
  readonly last: InteractivePart;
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
 * when no row was given, by the rules a message's own tracker uses for an
 * epoch: a block may grow, be replayed from a prefix, and close; it may not
 * change, and a closed block may not grow.
 *
 * @internal
 */
export function ownPart(
  held: PartOwnership | undefined,
  part: InteractivePart,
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
  update(part: InteractivePart): void;
  /**
   * Each `open` starts a fresh region compiler over the current source and
   * then follows later updates, so Retry and a Strict Mode remount both work
   * and neither makes a request.
   */
  readonly source: Extract<AnswerSource, { readonly open: unknown }>;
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
  let current: InteractivePart | undefined;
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
        const { createCompiler } = await loadCompiler();
        check();
        return new Promise<void>((resolve, reject) => {
          // Source text already handed to the compiler, in whole lines.
          let pushed = '';
          let finished = false;
          let revision = 0;
          const compiler = createCompiler((program) => {
            revision = program.revision;
            receive({ type: 'program', program });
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
                if (finished) {
                  if (phase !== 'streaming' && source !== pushed)
                    throw Error('Interactive source changed');
                } else if (phase === 'streaming') {
                  const whole = source.slice(0, source.lastIndexOf('\n') + 1);
                  if (whole.length > pushed.length) {
                    if (!whole.startsWith(pushed))
                      throw Error('Interactive source changed');
                    const lines = whole.slice(pushed.length);
                    pushed = whole;
                    compiler.push(lines);
                  } else if (
                    !pushed.startsWith(source) &&
                    !source.startsWith(pushed)
                  )
                    throw Error('Interactive source changed');
                } else {
                  let rest: string;
                  if (source.startsWith(pushed))
                    rest = source.slice(pushed.length) + '\n';
                  // The last line feed belonged to the closing line.
                  else if (pushed === source + '\n') rest = '';
                  else throw Error('Interactive source changed');
                  pushed = source;
                  finished = true;
                  compiler.push(rest + ':::\n');
                  compiler.finish();
                  if (!revision) throw Error('Missing interactive block');
                }
                if (finished && phase === 'complete') {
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
            compiler.push(':::jsx\n');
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
