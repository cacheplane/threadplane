import { describe, expect, it } from 'vitest';
import { createMarkdown } from './create-markdown.js';
import { createParserText } from './parser-text.js';

// This project has no Node types.
declare const process: {
  cpuUsage(from?: object): { user: number; system: number };
};

const whole = (source: string) => createParserText()(source);
const pieces = (source: string) => {
  const read = createParserText();
  return Array.from({ length: source.length }, (_, at) => read(source[at])).join('');
};
const parse = (source: string, step = source.length) => {
  const owner = createMarkdown({ generation: 'g', phase: 'streaming', content: '' });
  for (let at = step; at < source.length + step; at += step)
    owner.update({ generation: 'g', phase: 'streaming', content: source.slice(0, at) });
  owner.update({ generation: 'g', phase: 'complete', content: source });
  return owner.getSnapshot().root;
};
/** Processor time, which other work on the computer does not add to. */
const spent = (work: () => unknown) => {
  const from = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
};

// Each line once made one pattern of the Markdown parser try every way to
// share out a long run. The end of the line is what no way can match.
const run = (size: number, mark = ' ') => mark.repeat(size);
const hostile: Record<string, (size: number) => string> = {
  'a backtick fence with a backtick in its info': (n) => '```' + run(n) + '`',
  'a backtick fence with tabs': (n) => '```js' + run(n, '\t') + '`',
  'a tilde fence with a line separator': (n) => '~~~' + run(n) + 'a\u2028b',
  'a heading': (n) => '# a' + run(n) + 'b',
  'an indented heading': (n) => '   ###### a' + run(n, ' \t') + 'b',
  'a heading with a line separator': (n) => '# ' + run(n) + 'a\u2028b',
  'a heading with two runs and a line separator': (n) =>
    '# a' + run(n) + 'b' + run(n) + 'c\u2028' + run(n) + 'd',
  'a heading with many runs': (n) => '# a' + (run(100) + 'b').repeat(n / 100),
  'a heading with many runs and a line separator': (n) =>
    '# ' + run(100) + ('b' + run(100)).repeat(n / 100) + '\u2028c',
  'a heading with other spaces': (n) => '# a' + run(n, '\u00a0') + 'b',
  'a heading with many number signs': (n) => '# ' + run(n, '#') + 'a',
  'a heading with number signs and a line separator': (n) =>
    '#' + run(24) + run(n, '#') + 'a\u2028b',
  'a heading in a quoted table': (n) => '> | a |\n> # a' + run(n) + 'b',
  'a table alignment row': (n) => '| a |\n|-|-' + run(n) + 'x',
  'a table alignment row after a wide cell edge': (n) =>
    '| a |\n|' + run(200) + '|-|-' + run(n) + 'x',
  'an indented table alignment row': (n) => '| a |\n' + run(200) + '|-|-' + run(n) + 'x',
  'a table alignment row without outer pipes': (n) => '| a |\n-|-' + run(n) + 'x',
  'a thematic break': (n) => '---' + run(n) + 'x',
  'a thematic break of stars': (n) => '* * *' + run(n) + 'x',
};

describe('lines that are slow to match', () => {
  describe.each(Object.entries(hostile))('%s', (_name, line) => {
    it('is parsed quickly in one piece', { timeout: 60_000 }, () => {
      // The small size first, so a slow pattern fails here and never hangs.
      for (const size of [400, 1_600, 60_000])
        expect(spent(() => parse(line(size)))).toBeLessThan(1_500);
    });
    it('is parsed quickly one character at a time', { timeout: 60_000 }, () => {
      for (const size of [100, 400, 3_000])
        expect(spent(() => parse(line(size) + ' and more'.repeat(20), 1))).toBeLessThan(4_000);
    });
    it('reads the same whole and in pieces', () => {
      const source = `${line(1_000)}\n\n${line(300)}\nafter`;
      expect(pieces(source)).toBe(whole(source));
    });
  });
});

// The reader looks at every space of a long run. It must not look at the line
// before it each time.
describe('long lines that are quick to match', () => {
  const lines: Record<string, string> = {
    spaces: run(400_000),
    'quotes, then spaces': '>  '.repeat(60_000) + run(60_000),
    'cells, then spaces': '| '.repeat(60_000) + run(60_000),
    'cells and a word, then spaces': '| '.repeat(60_000) + 'a' + run(60_000),
  };
  it.each(Object.entries(lines))('reads quickly: %s', (_name, line) => {
    expect(spent(() => whole(line))).toBeLessThan(1_000);
  });
});

describe('text the parser is given', () => {
  // Boxes and columns of comments in code are drawn with spaces.
  const box = (width: number) =>
    [
      '#'.repeat(width),
      '#' + ' '.repeat(width - 2) + '#',
      '# Title' + ' '.repeat(width - 8) + '#',
      '# ' + '#'.repeat(width - 4) + ' #',
      '#'.repeat(width),
    ].join('\n');
  const ordinary: Record<string, string> = {
    prose: 'One  two.  \nThree' + ' '.repeat(500) + 'four\n\n    code' + ' '.repeat(500) + 'x',
    headings: '# One\n\n##   Two   ##\n\n### Three ' + '\t'.repeat(20) + 'x',
    'a box of number signs in code': '```sh\n' + box(120) + '\n```',
    'columns in code':
      '```py\n' + ('x = 1' + ' '.repeat(300) + '# note\n').repeat(3) + '# a' + ' '.repeat(60) + 'b' + ' '.repeat(60) + 'c\n```',
    'columns in indented code':
      '```py\ndef f():\n    # a' + ' '.repeat(300) + 'b\n```\n\n    # a' + ' '.repeat(300) + 'b',
    'a wide table':
      '| a' + ' '.repeat(300) + '| b |\n|' + '-'.repeat(300) + '|:-:|\n| 1' + ' '.repeat(300) + '| - |',
    'a wide box in code': '```\n|' + ' '.repeat(300) + '|\n+' + '-'.repeat(300) + '+\n```',
    lists: '- a' + ' '.repeat(300) + 'b\n  * c\n1.  d\n- [ ] e',
    quotes: '>     a' + ' '.repeat(300) + 'b\n> > c',
    fences: '```ts   title="a.ts"\ncode\n```   \n\n~~~  js\ncode\n~~~',
    'code spans': '`' + ' '.repeat(300) + '`` a ``' + ' '.repeat(300) + 'b',
  };
  it.each(Object.entries(ordinary))('is not changed: %s', (_name, source) => {
    expect(whole(source)).toBe(source);
    expect(pieces(source)).toBe(source);
  });

  it('loses only what a long run on a risky line has to spare', () => {
    expect(whole('# a' + ' '.repeat(5_000) + 'b')).toBe('# a' + ' '.repeat(128) + 'b');
    expect(whole('# a' + ' '.repeat(5_000) + 'b c  d')).toBe('# a' + ' '.repeat(128) + 'b c d');
    // The next line starts afresh.
    expect(whole('#' + ' '.repeat(5_000) + '\n# a  b')).toBe('#' + ' '.repeat(128) + '\n# a  b');
  });

  it('gives line endings as LF, in pieces too', () => {
    const source = 'a\r\nb\rc\r\r\n\n# d\r\n';
    expect(whole(source)).toBe('a\nb\nc\n\n\n# d\n');
    expect(pieces(source)).toBe('a\nb\nc\n\n\n# d\n');
  });

  it('reads a line separator in the info of a fence', () => {
    for (const source of ['```js\u2028a\ncode\n```', '```\u2029js\ncode\n```'])
      for (const step of [source.length, 1])
        expect(parse(source, step)?.children).toMatchObject([
          { type: 'code-block', language: 'js', text: 'code' },
        ]);
  });

  it('keeps the heading, the fence and the table of a shortened line', () => {
    const wide = ' '.repeat(5_000);
    expect(parse(`#${wide}Title${wide}#`)?.children).toMatchObject([
      { type: 'heading', level: 1, children: [{ type: 'text', text: 'Title' }] },
    ]);
    expect(parse(`\`\`\`${wide}js${wide}\ncode\n\`\`\``)?.children).toMatchObject([
      { type: 'code-block', language: 'js', text: 'code' },
    ]);
    expect(parse(`| a | b |\n|-${wide}|${wide}-:|\n| 1 | 2 |`)?.children).toMatchObject([
      { type: 'table', alignments: [null, 'right'] },
    ]);
  });
});
