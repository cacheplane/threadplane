import type { Compiler } from './language.js';

/**
 * A block in a message is the plain JSX alone. The `:::` lines belong to the
 * standalone answer the package guide also describes, and the parser would
 * call the first of them only an unexpected token.
 */
export function refuseRegion(source: string) {
  if (/^\s*:::/.test(source))
    throw Error('A block in a message is plain JSX. Remove the ::: lines.');
}

/**
 * Run the compiler over a block. What it throws keeps its class and message
 * and is marked with the source it refused. A mark and not a class of its
 * own, because the compiler and the bindings are separate files of the
 * package, each with its own copy of this module.
 */
function compiling(source: string, work: () => void) {
  try {
    work();
  } catch (error) {
    if (error instanceof Error)
      Reflect.defineProperty(error, 'refused', { value: source });
    throw error;
  }
}

/**
 * Hand one block's growing source to a region compiler in whole lines, each
 * line once. A snapshot can be shorter than the one before it: the Markdown
 * parser shows the start of a line, then withholds it when it may close the
 * fence, and the last line feed belongs to the closing line. So an unfinished
 * line is never handed over, and a source shorter than what was handed over
 * waits.
 */
export function createBlockLines(
  /** `whole` belongs to the package's own compiler, not to its public type. */
  compiler: Compiler & { whole?(): void }
) {
  let pushed = '';
  let finished = false;
  compiler.push(':::jsx\n');
  return {
    /** The block closed and its region was compiled to the end. */
    get finished() {
      return finished;
    },
    /** `closed` when the source is the block's last. Throws when it was replaced. */
    update(source: string, closed: boolean) {
      if (finished) {
        if (closed && source !== pushed)
          throw Error('Interactive source changed');
      } else if (!closed) {
        const whole = source.slice(0, source.lastIndexOf('\n') + 1);
        if (whole.length > pushed.length) {
          if (!whole.startsWith(pushed))
            throw Error('Interactive source changed');
          const lines = whole.slice(pushed.length);
          pushed = whole;
          compiling(whole, () => {
            refuseRegion(whole);
            compiler.push(lines);
          });
        } else if (!pushed.startsWith(source) && !source.startsWith(pushed))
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
        compiling(source, () => {
          refuseRegion(source);
          // A restored block is here from the start. Trying each of its lines
          // for an early child would parse it several times for one frame.
          compiler.whole?.();
          compiler.push(rest + ':::\n');
          compiler.finish();
        });
      }
    },
  };
}
