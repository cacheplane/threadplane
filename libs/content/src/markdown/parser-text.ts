// What the runs of one line may hold in all beyond their first characters.
// Enough for a wide box or for columns, drawn in the comments of a program.
const SPARE = 128;

/**
 * A few characters that stand for the line so far, so that a long line is
 * never read again. One of the slow patterns can match a line that starts as a
 * heading ('#') or as a line of backticks that is no fence after all ('```'),
 * and one of nothing but the marks of a rule or a table's alignment row ('-').
 * A quote can hold a table, and a table's lines can be any of them. A line can
 * still become one of these while it holds only spaces and quote marks, or
 * those and the edges of cells (':'). No other line can ('a').
 */
const start = (line: string): string => {
  const rest = line.replace(/^\s{0,3}(>\s{0,4})*(?=>)/, '');
  const [open, , mark] = /^\s{0,3}(>\s{0,4})?(#|```|`{0,2}$)/.exec(rest) ?? [];
  return open !== undefined
    ? mark || rest
    : /^[\s>:|]*$/.test(rest)
    ? ':'
    : /^[\s>:|]*[-*_][-:|*_\s]*$/.test(rest)
    ? '-'
    : 'a';
};

/**
 * Makes the reader that every Markdown source passes through on its way to
 * the parser, in pieces of any size and always to the same text.
 *
 * It gives line endings as LF, the only one the parser understands.
 *
 * It also shortens long runs on the lines that would stop the page. The
 * parser's patterns for a heading and an alignment row try every way to share
 * out a run of spaces, in time that grows with the cube of its
 * length, so one short line could take minutes. A run of number signs after a
 * space is slow in a heading too. Only lines that start like one of those
 * change. Markdown shows no such run there, but a program can: a line of code
 * that starts like one keeps its first 128 repeated spaces in all.
 *
 * It holds no parser, so code that loads on first use can share it.
 *
 * @experimental
 */
export function createParserText(): (source: string) => string {
  // Whether the source so far ends in a CR, and what its last line has held.
  let cr = false,
    line = '',
    last = '',
    spaced = false,
    spare = 0,
    risky = false;
  return (source) => {
    // An LF that completes a CR already read is not a second line.
    const text = (cr ? source.replace(/^\n/, '') : source).replace(/\r\n?/g, '\n');
    if (source) cr = source.endsWith('\r');
    // One line feed, space or number sign at a time, or words with one space
    // between them.
    return text.replace(/\n|[^\s#]+(?: [^\s#]+)*|[^]/g, (part) => {
      if (part === '\n') {
        line = last = '';
        spaced = risky = false;
        spare = 0;
        return part;
      }
      const space = /^\s/.test(part);
      // A line separator in a heading is one more way to be slow.
      if (/[\u2028\u2029]/.test(part) && line === '#') part = ' ';
      const kind = space ? ' ' : part;
      if (kind === last && (space || (spaced && part === '#'))) {
        risky ||= !(++spare % SPARE) && /#|```|-/.test(line);
        if (risky) return '';
      }
      spaced ||= /\s/.test(part);
      last = kind;
      if (line !== 'a') line = start(line + part);
      return part;
    });
  };
}
