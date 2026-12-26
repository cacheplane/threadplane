import { describe, expect, it } from 'vitest';
import { completeDelivery, type Message } from '@threadplane/core';
import { createMarkdown } from '../markdown/index.js';
import { interactiveAnswerBlocks } from '../message-parts/index.js';
import { interactiveEligible, interactiveLimits } from './index.js';
import { scanFences } from './interactive.js';

// This project has no Node types.
declare const process: {
  cpuUsage(from?: object): { user: number; system: number };
};

const fence = (source: string, close = true) =>
  '```threadplane-ui-v1\n' + source + (close ? '\n```' : '');

function locate(content: string, phase: 'streaming' | 'complete') {
  const owner = createMarkdown({ generation: 'g', phase, content });
  const { document, root } = owner.getSnapshot();
  const blocks = interactiveAnswerBlocks(document, root?.children ?? []);
  owner.dispose();
  return blocks;
}

describe('interactiveLimits', () => {
  it('is the one source of the language and the limits', () => {
    expect(interactiveLimits()).toEqual({
      language: 'threadplane-ui-v1',
      blocks: 4,
      messageUnits: 65536,
    });
    expect(interactiveLimits()).toBe(interactiveLimits());
    expect(Object.isFrozen(interactiveLimits())).toBe(true);
  });
});

describe('interactiveEligible', () => {
  const base = { id: 'm', content: '', delivery: completeDelivery('m', 'error') };
  it('accepts every assistant message', () => {
    expect(interactiveEligible({ ...base, role: 'assistant' })).toBe(true);
    expect(
      interactiveEligible({
        ...base,
        role: 'assistant',
        toolCallIds: ['t1'],
        blocks: [{ type: 'image', url: 'https://example.test/a.png' }],
      } as unknown as Message)
    ).toBe(true);
  });
  it.each(['user', 'system', 'tool'] as const)('refuses %s', (role) => {
    expect(interactiveEligible({ ...base, role })).toBe(false);
  });
});

describe('interactiveAnswerBlocks', () => {
  it('locates root fences by child position with phases and reasons', () => {
    const streaming = locate(`A\n\n${fence('a')}\n\nB\n\n${fence('b', false)}`, 'streaming');
    expect([...streaming]).toEqual([
      [1, { type: 'interactive', index: 0, position: 1, source: 'a', phase: 'closed' }],
      [3, { type: 'interactive', index: 1, position: 3, source: 'b', phase: 'streaming' }],
    ]);
    const complete = locate(`A\n\n${fence('a')}\n\nB\n\n${fence('b', false)}`, 'complete');
    expect([...complete.values()]).toEqual([
      { type: 'interactive', index: 0, position: 1, source: 'a', phase: 'complete' },
      {
        type: 'interactive',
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
      '```threadplane-ui-v1 title="x"\na\n```',
      // Indented by one to three spaces, at the root and after a list item.
      ' ```threadplane-ui-v1\n a\n ```',
      '   ```threadplane-ui-v1\n   a\n   ```',
      '- item\n\n  ```threadplane-ui-v1\n  a\n  ```',
      '- item\n\n   ```threadplane-ui-v1\n   a\n   ```',
      '1. item\n   ```threadplane-ui-v1\n   a\n   ```',
      '- item\n\n    ```threadplane-ui-v1\n    a\n    ```',
      '\t```threadplane-ui-v1\na\n```\n```',
      '> ```threadplane-ui-v1\n> a\n> ```',
      '```tsx\nconst a = "threadplane-ui-v1";\n```',
      '~~~md\n```threadplane-ui-v1\na\n```\n~~~',
    ];
    for (const content of inert)
      for (const phase of ['streaming', 'complete'] as const)
        expect([content, phase, locate(content, phase).size]).toEqual([content, phase, 0]);
    expect(locate(inert.join('\n\n'), 'complete').size).toBe(0);
  });

  it('accepts only an opening line at column 0, with either mark', () => {
    for (const content of [
      fence('a'),
      '~~~threadplane-ui-v1\na\n~~~',
      '``` threadplane-ui-v1  \na\n```',
      'Text\n```threadplane-ui-v1\na\n   ```',
    ])
      expect([...locate(content, 'complete').values()].map((b) => b.source)).toEqual(['a']);
  });

  it('keeps a real block after an indented one with the same source', () => {
    const content = `- item\n\n  ${fence('a').replace(/\n/g, '\n  ')}\n\nText\n\n${fence('  a')}`;
    expect([...locate(content, 'complete')]).toEqual([
      [3, { type: 'interactive', index: 0, position: 3, source: '  a', phase: 'complete' }],
    ]);
  });

  // Known limitation: @cacheplane/partial-markdown does not recognise a fence
  // of four or more backticks, so it reads the outer fence as prose and the
  // quoted block as a root block. Pinned here, not fixed.
  it('still detects a block quoted inside a four-backtick fence', () => {
    const blocks = locate('````md\n```threadplane-ui-v1\na\n```\n````', 'complete');
    expect([...blocks.values()].map((b) => [b.source, b.phase])).toEqual([['a', 'complete']]);
  });

  // The raw line scan sees a fence inside an HTML block and the parser does
  // not, so the two cannot be paired. Nothing in such a message is a block.
  it.each([
    '<div>\n  ```threadplane-ui-v1\na\n  ```\n</div>\n\n```threadplane-ui-v1\na\n```',
    '<div>\n```threadplane-ui-v1\na\n```\n</div>\n\n ```threadplane-ui-v1\na\n ```',
    '<div>\n```threadplane-ui-v1\nP1\n```\n</div>\n\n ```threadplane-ui-v1\nP1\n ```\n\nafter',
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
      () => '~~~md\n```threadplane-ui-v1\nquoted\n```\n~~~',
      () => '```threadplane-ui-v1 title\nnot a block\n```',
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
        `${mark}threadplane-ui-v1`,
        `${mark} threadplane-ui-v1  `,
        `${mark}\u2029threadplane-ui-v1\u2028`,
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
        const found = interactiveAnswerBlocks(document, root?.children ?? []).size;
        // The count check itself: the scan and the parser agree at every prefix.
        expect(
          (root?.children ?? []).filter(
            (node) =>
              node.type === 'code-block' &&
              node.variant === 'fenced' &&
              node.language === 'threadplane-ui-v1' &&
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
        interactiveAnswerBlocks(document, root?.children ?? []).size,
        JSON.stringify(content)
      ).toBe(wanted);
      owner.dispose();
    }
  }, 30_000);

  it('skips a fence that has opened without source', () => {
    expect(locate('A\n\n```threadplane-ui-v1\n', 'streaming').size).toBe(0);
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
        const titled = `${mark}threadplane-ui-v1${separator}title\na\n${mark}`;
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
    const content = `${fence('a')}\n\n${'x'.repeat(interactiveLimits().messageUnits)}`;
    expect([...locate(content, 'complete').values()]).toEqual([
      { type: 'interactive', index: 0, position: 0, source: 'a', phase: 'incomplete', reason: 'limit' },
    ]);
    const exact = `${fence('a')}\n\n`;
    const padded = exact + 'x'.repeat(interactiveLimits().messageUnits - exact.length);
    expect(padded.length).toBe(65536);
    expect([...locate(padded, 'complete').values()][0].phase).toBe('complete');
  });
});
