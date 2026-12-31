import { describe, expect, it } from 'vitest';
import { completeDelivery, type Message } from '@threadplane/core';
import { createMarkdown } from '../markdown/index.js';
import { answerUiBlocks } from '../message-parts/index.js';
import { answerUiEligible, answerUiLimits, namesAnswerUi } from './index.js';
import { scanFences } from './answer-ui.js';

// This project has no Node types.
declare const process: {
  cpuUsage(from?: object): { user: number; system: number };
};

const fence = (source: string, close = true) =>
  '```answer-ui-v1\n' + source + (close ? '\n```' : '');

function locate(content: string, phase: 'streaming' | 'complete') {
  const owner = createMarkdown({ generation: 'g', phase, content });
  const { document, root } = owner.getSnapshot();
  const blocks = answerUiBlocks(document, root?.children ?? []);
  owner.dispose();
  return blocks;
}

describe('answerUiLimits', () => {
  it('is the one source of the language and the limits', () => {
    expect(answerUiLimits()).toEqual({
      language: 'answer-ui-v1',
      blocks: 4,
      messageUnits: 65536,
    });
    expect(answerUiLimits()).toBe(answerUiLimits());
    expect(Object.isFrozen(answerUiLimits())).toBe(true);
  });
});

describe('the former block language', () => {
  const old = (text: string) => text.replaceAll('answer-ui-v1', 'threadplane-ui-v1');

  it('still locates the blocks of a saved reply, also next to a current one', () => {
    const saved = `A\n\n${old(fence('a'))}\n\nB\n\n${fence('b')}`;
    expect([...locate(saved, 'complete').values()].map(({ index, source }) => [index, source])).toEqual([
      [0, 'a'],
      [1, 'b'],
    ]);
  });

  it('is told apart from other languages', () => {
    expect(namesAnswerUi(old(fence('a')))).toBe(true);
    expect(namesAnswerUi('answer-ui-v1', true)).toBe(true);
    expect(namesAnswerUi('threadplane-ui-v1', true)).toBe(true);
    for (const other of ['answer-ui-v2', 'xanswer-ui-v1', 'answer-ui-v10', 'threadplane-ui', '', undefined])
      expect(namesAnswerUi(other, true)).toBe(false);
  });
});

describe('answerUiEligible', () => {
  const base = { id: 'm', content: '', delivery: completeDelivery('m', 'error') };
  it('accepts every assistant message', () => {
    expect(answerUiEligible({ ...base, role: 'assistant' })).toBe(true);
    expect(
      answerUiEligible({
        ...base,
        role: 'assistant',
        toolCallIds: ['t1'],
        blocks: [{ type: 'image', url: 'https://example.test/a.png' }],
      } as unknown as Message)
    ).toBe(true);
  });
  it.each(['user', 'system', 'tool'] as const)('refuses %s', (role) => {
    expect(answerUiEligible({ ...base, role })).toBe(false);
  });
});

describe('answerUiBlocks', () => {
  it('locates root fences by child position with phases and reasons', () => {
    const streaming = locate(`A\n\n${fence('a')}\n\nB\n\n${fence('b', false)}`, 'streaming');
    expect([...streaming]).toEqual([
      [1, { type: 'answer-ui', index: 0, position: 1, source: 'a', phase: 'closed' }],
      [3, { type: 'answer-ui', index: 1, position: 3, source: 'b', phase: 'streaming' }],
    ]);
    const complete = locate(`A\n\n${fence('a')}\n\nB\n\n${fence('b', false)}`, 'complete');
    expect([...complete.values()]).toEqual([
      { type: 'answer-ui', index: 0, position: 1, source: 'a', phase: 'complete' },
      {
        type: 'answer-ui',
        index: 1,
        position: 3,
        source: 'b',
        phase: 'incomplete',
        reason: 'unclosed',
      },
    ]);
    expect(Object.isFrozen(complete.get(1))).toBe(true);
  });

  it('accepts a closing line without a trailing line feed', () => {
    expect([...locate(fence('a'), 'complete').values()][0].phase).toBe('complete');
  });

  it('ignores titled, quoted, indented, list-nested and ordinary fences', () => {
    const inert = [
      '```answer-ui-v1 title="x"\na\n```',
      // Indented by one to three spaces, at the root and after a list item.
      ' ```answer-ui-v1\n a\n ```',
      '   ```answer-ui-v1\n   a\n   ```',
      '- item\n\n  ```answer-ui-v1\n  a\n  ```',
      '- item\n\n   ```answer-ui-v1\n   a\n   ```',
      '1. item\n   ```answer-ui-v1\n   a\n   ```',
      '- item\n\n    ```answer-ui-v1\n    a\n    ```',
      '\t```answer-ui-v1\na\n```\n```',
      '> ```answer-ui-v1\n> a\n> ```',
      '```tsx\nconst a = "answer-ui-v1";\n```',
      '~~~md\n```answer-ui-v1\na\n```\n~~~',
    ];
    for (const content of inert)
      for (const phase of ['streaming', 'complete'] as const)
        expect([content, phase, locate(content, phase).size]).toEqual([content, phase, 0]);
    expect(locate(inert.join('\n\n'), 'complete').size).toBe(0);
  });

  it('accepts only an opening line at column 0, with either mark', () => {
    for (const content of [
      fence('a'),
      '~~~answer-ui-v1\na\n~~~',
      '``` answer-ui-v1  \na\n```',
      'Text\n```answer-ui-v1\na\n   ```',
    ])
      expect([...locate(content, 'complete').values()].map((b) => b.source)).toEqual(['a']);
  });

  it('keeps a real block after an indented one with the same source', () => {
    const content = `- item\n\n  ${fence('a').replace(/\n/g, '\n  ')}\n\nText\n\n${fence('  a')}`;
    expect([...locate(content, 'complete')]).toEqual([
      [3, { type: 'answer-ui', index: 0, position: 3, source: '  a', phase: 'complete' }],
    ]);
  });

  it.each(['````', '~~~~~'])('keeps examples inside %s inert at every prefix and interruption', (outer) => {
    const legacy = fence('example').replace('answer-ui-v1', 'threadplane-ui-v1').replaceAll('`', '~');
    const content = [
      '   ' + outer + 'md', fence('example'), outer.slice(1), outer + ' suffix',
      legacy, outer + outer[0],
    ].join('\r\n');
    for (let end = 1; end <= content.length; end++) {
      const prefix = content.slice(0, end);
      for (const phase of ['streaming', 'complete'] as const)
        expect(locate(prefix, phase).size, JSON.stringify(prefix)).toBe(0);
    }
  });

  it('counts only real blocks around nested listings, even with identical source', () => {
    const quoted = ['`````md', '````md', fence('a'), '````', fence('a'), '``````'].join('\n');
    const content = [fence('a'), quoted, fence('a')].join('\n\n');
    for (const phase of ['streaming', 'complete'] as const) {
      const blocks = [...locate(content, phase).values()];
      expect(blocks.map(({ index, position, source }) => [index, position, source])).toEqual([
        [0, 0, 'a'],
        [1, 6, 'a'],
      ]);
    }
  });

  it.each([
    ['<!--', '````', '-->', '````'],
    ['<!--', '~~~js', '-->', '~~~~'],
    ['<pre>', '  ```js', '</pre>', '````'],
    ['<?xml', '~~~~', '?>', '~~~~'],
    ['<!DOCTYPE', '````', '>', '````'],
    ['<![CDATA[', '~~~js', ']]>', '~~~~'],
    ['<div>', '````md', '</div>', '````'],
    ['<custom>', '~~~~', '</custom>', '~~~~'],
    ['- <!--', '  ````', '  -->', '````'],
    ['> <!--', '~~~~', '> -->', '~~~~'],
    ['- <div>', '  ````', '  </div>', '````'],
    ['> <pre>', '~~~~', '> </pre>', '~~~~'],
    ['$$', '````', '$$', '````'],
    ['\\[', '~~~js', '\\]', '~~~~'],
  ])('never lets a delimiter in %s close the next listing: %s', (start, hidden, end, outer) => {
    const source = 'function Answer() { return <text>demo</text> }';
    const before = [start, hidden, end, '', outer, ''].join('\n');
    const listing = [fence(source), outer].join('\n');
    for (let at = 1; at <= listing.length; at++) {
      const content = before + listing.slice(0, at);
      for (const phase of ['streaming', 'complete'] as const)
        expect(locate(content, phase).size, JSON.stringify(content)).toBe(0);
    }
  });

  it('keeps a real block after HTML examples in ordinary code', () => {
    for (const example of [
      '~~~html\n<!--\n````\n-->\n~~~',
      '    <!--\n    ````\n    -->',
      '> ```answer-ui-v1\n> code\n> ```',
    ]) {
      const content = [example, '````', fence('demo'), '````', fence('real')].join('\n\n');
      for (const phase of ['streaming', 'complete'] as const)
        expect([...locate(content, phase).values()].map((part) => part.source)).toEqual(['real']);
    }
  });

  it('also checks literal blocks nested under a container in a supplied tree', () => {
    const content = ['<!--', '````', '-->', '', '````', fence('demo'), '````'].join('\n');
    const owner = createMarkdown({ generation: 'g', phase: 'complete', content });
    const { document, root } = owner.getSnapshot();
    const [literal, ...rest] = root!.children;
    const list = { type: 'list', status: 'complete', children: [{ type: 'list-item', children: [literal] }] };
    expect(answerUiBlocks(document, [list, ...rest]).size).toBe(0);
    owner.dispose();
  });

  // The raw line scan sees a fence inside an HTML block and the parser does
  // not, so the two cannot be paired. Nothing in such a message is a block.
  it.each([
    '<div>\n  ```answer-ui-v1\na\n  ```\n</div>\n\n```answer-ui-v1\na\n```',
    '<div>\n```answer-ui-v1\na\n```\n</div>\n\n ```answer-ui-v1\na\n ```',
    '<div>\n```answer-ui-v1\nP1\n```\n</div>\n\n ```answer-ui-v1\nP1\n ```\n\nafter',
  ])('finds no block when the scan and the parser count differently: %j', (content) => {
    for (const phase of ['streaming', 'complete'] as const)
      expect([phase, locate(content, phase).size]).toEqual([phase, 0]);
  });

  it('never loses a column-0 block while a document streams', () => {
    // A small deterministic generator, so a failure names its document.
    let state = 0x2f6e2b1;
    const random = (below: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % below;
    };
    const pick = <T,>(items: readonly T[]) => items[random(items.length)];
    const pieces = [
      () => 'Some *prose* here.',
      () => '# Heading',
      () => '- one\n- two',
      () => '> quoted',
      () => 'Line one\nline `two`',
      () => '```ts\nconst a = `x`;\n```',
      () => '~~~md\n```answer-ui-v1\nquoted\n```\n~~~',
      () => '````md\n```answer-ui-v1\nquoted\n```\n````',
      () => '~~~~md\n```answer-ui-v1\nquoted\n```\n~~~~',
      () => '```answer-ui-v1 title\nnot a block\n```',
      () => '~~~js\u2028title\ncode\n~~~',
      () => '| a | b |\n| - | - |\n| 1 | 2 |',
    ];
    const sources = [
      'a',
      'const a = 1;\nreturn <A />;',
      'const s = `x`;\n\n  ``\n<B/>',
      '  indented\n\n\nafter blanks',
      '~~\n``',
    ];
    const tagged = () => {
      const mark = pick(['```', '~~~']);
      const body = pick(sources);
      const open = pick([
        `${mark}answer-ui-v1`,
        `${mark} answer-ui-v1  `,
        `${mark}\u2029answer-ui-v1\u2028`,
      ]);
      return `${open}\n${body}\n${pick([mark, `${mark}  `, ` ${mark}`, `${mark}${mark[0]}`])}`;
    };
    for (let run = 0; run < 80; run++) {
      const count = 1 + random(4);
      const chunks: string[] = [];
      let wanted = 0;
      for (let at = 0; at < count; at++) {
        if (random(3)) chunks.push(pick(pieces)());
        chunks.push(tagged());
        wanted++;
      }
      if (random(2)) chunks.push(pick(pieces)());
      const content = chunks.join(pick(['\n', '\n\n', '\n\n\n'])) + pick(['', '\n']);
      const owner = createMarkdown(
        { generation: 'g', phase: 'streaming', content: '' },
        { violationPolicy: 'rebuild' }
      );
      let most = 0;
      for (let end = 1; end <= content.length; end++) {
        owner.update({ generation: 'g', phase: 'streaming', content: content.slice(0, end) });
        const { document, root } = owner.getSnapshot();
        const found = answerUiBlocks(document, root?.children ?? []).size;
        // The count check itself: the scan and the parser agree at every prefix.
        expect(
          (root?.children ?? []).filter(
            (node) =>
              node.type === 'code-block' &&
              node.variant === 'fenced' &&
              node.language === 'answer-ui-v1' &&
              !node.meta
          ).length,
          `${JSON.stringify(content)} at ${end}`
        ).toBe(scanFences(document.content).filter((fence) => fence.body !== undefined).length);
        // A block that was found is never taken away by later text.
        expect(found, `${JSON.stringify(content)} at ${end}`).toBeGreaterThanOrEqual(most);
        most = found;
      }
      owner.update({ generation: 'g', phase: 'complete', content });
      const { document, root } = owner.getSnapshot();
      expect(
        answerUiBlocks(document, root?.children ?? []).size,
        JSON.stringify(content)
      ).toBe(wanted);
      owner.dispose();
    }
  }, 30_000);

  it('skips a fence that has opened without source', () => {
    expect(locate('A\n\n```answer-ui-v1\n', 'streaming').size).toBe(0);
  });

  it('scans long delimiters without comparing each short line to the whole opener', () => {
    const marks = '~'.repeat(30_000);
    const listing = '~~~~\n'.repeat(5_000) + fence('example');
    const content = [marks, listing, marks, fence('real')].join('\n');
    expect(scanFences(content).map(({ body, eligible }) => [body, eligible])).toEqual([
      ['example', false],
      ['real', true],
    ]);
  });

  it('is quick on a line that once took a time cubic in its length', () => {
    const spent = (work: () => unknown) => {
      const from = process.cpuUsage();
      work();
      const { user, system } = process.cpuUsage(from);
      return (user + system) / 1000;
    };
    // The small size first, so a slow pattern fails here and never hangs.
    for (const size of [1_600, 60_000])
      for (const line of [
        '```' + ' '.repeat(size) + '`',
        '```a' + ' \t'.repeat(size / 2) + '`',
        '~~~' + ' '.repeat(size) + 'a\u2028b',
        '# a' + ' '.repeat(size) + 'b',
      ]) {
        expect(spent(() => scanFences(line))).toBeLessThan(500);
        // The tilde line opens a fence, which has to end before the block.
        const end = line.startsWith('~~~') ? '\n~~~' : '';
        const content = `${line}${end}\n\n${fence('a')}`;
        expect(
          spent(() =>
            expect([...locate(content, 'complete').values()]).toMatchObject([
              { source: 'a', phase: 'complete' },
            ])
          )
        ).toBeLessThan(1_500);
      }
  }, 60_000);

  it('reads a Unicode line separator in an opening line as the parser does', () => {
    for (const separator of ['\u2028', '\u2029'])
      for (const mark of ['```', '~~~']) {
        const other = `${mark}js${separator}title\ncode\n${mark}`;
        expect([...locate(`${other}\n\n${fence('a')}`, 'complete').values()]).toMatchObject([
          { source: 'a', phase: 'complete' },
        ]);
        // A second word after the language is a title: never interactive.
        const titled = `${mark}answer-ui-v1${separator}title\na\n${mark}`;
        expect([...locate(titled, 'complete')]).toEqual([]);
      }
  });

  it('finds a block that holds a line with a long run of spaces', () => {
    const source = `<p>\n# a${' '.repeat(5_000)}b\n</p>`;
    for (const phase of ['streaming', 'complete'] as const)
      expect([...locate(fence(source), phase).values()]).toMatchObject([
        { source: expect.stringMatching(/^<p>\n# a +b\n<\/p>$/) },
      ]);
  });

  it('marks only blocks past the limit', () => {
    const content = Array.from({ length: 6 }, (_, i) => fence(`b${i}`)).join('\n\n');
    expect([...locate(content, 'complete').values()].map((b) => [b.phase, b.reason])).toEqual([
      ['complete', undefined],
      ['complete', undefined],
      ['complete', undefined],
      ['complete', undefined],
      ['incomplete', 'limit'],
      ['incomplete', 'limit'],
    ]);
    expect([...locate(content, 'streaming').values()].map((b) => b.phase)).toEqual([
      'closed', 'closed', 'closed', 'closed', 'incomplete', 'incomplete',
    ]);
  });

  it('marks every block of an over-long message', () => {
    const content = `${fence('a')}\n\n${'x'.repeat(answerUiLimits().messageUnits)}`;
    expect([...locate(content, 'complete').values()]).toEqual([
      { type: 'answer-ui', index: 0, position: 0, source: 'a', phase: 'incomplete', reason: 'limit' },
    ]);
    const exact = `${fence('a')}\n\n`;
    const padded = exact + 'x'.repeat(answerUiLimits().messageUnits - exact.length);
    expect(padded.length).toBe(65536);
    expect([...locate(padded, 'complete').values()][0].phase).toBe('complete');
  });
});
