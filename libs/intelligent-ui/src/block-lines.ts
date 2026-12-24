import type { Compiler } from './language.js';

/**
 * Hand one block's growing source to a region compiler in whole lines, each
 * line once. A snapshot can be shorter than the one before it: the Markdown
 * parser shows the start of a line, then withholds it when it may close the
 * fence, and the last line feed belongs to the closing line. So an unfinished
 * line is never handed over, and a source shorter than what was handed over
 * waits.
 */
export function createBlockLines(compiler: Compiler) {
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
          compiler.push(lines);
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
        compiler.push(rest + ':::\n');
        compiler.finish();
      }
    },
  };
}
