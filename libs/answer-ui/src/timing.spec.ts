import { expect, it } from 'vitest';
import { middle, moments, spread, summarize } from '../eval/timing';
import { blocksOf } from '../eval/reply';

const fence = '```answer-ui-v1\n';
const text = `Hello.\n\n${fence}code\n\`\`\`\nBye.`;

it('takes the first word when there is one to read', () => {
  const reply = {
    text,
    ms: 900,
    marks: [
      [100, 0],
      [200, 6],
      [300, 8 + 5],
      [400, 8 + fence.length + 5],
      [800, text.length],
    ] as [number, number][],
  };
  expect(moments(reply)).toEqual({ word: 200, block: 300, end: 900 });
});

it('does not count blank text as a word, or a block that never came', () => {
  expect(
    moments({ text: '\n\nYes', ms: 50, marks: [[10, 2], [20, 5]] })
  ).toEqual({ word: 20, block: undefined, end: 50 });
  expect(moments({ text: '', ms: 5, marks: [] }).word).toBeUndefined();
});

it('uses raw streaming offsets for CRLF and ignores examples inside Markdown code', () => {
  const content = 'Hi\r\n\r\n~~~answer-ui-v1\r\none\r\ntwo\r\n~~~\r\n\r\n```threadplane-ui-v1\nthree\n```';
  const parts = blocksOf(content);
  expect(parts.map((b) => b.source)).toEqual(['one\ntwo', 'three']);
  expect(parts[0].opening).toBe(content.indexOf('~~~'));
  expect(parts[0].offset(4)).toBe(content.indexOf('two'));
  expect(parts[1].offset(0)).toBe(content.indexOf('three'));
  expect(blocksOf('~~~md\n' + text + '\n~~~')).toEqual([]);
  expect(blocksOf(fence + 'unfinished')).toEqual([]);
});

it('reports the middle and the slow end', () => {
  const list = Array.from({ length: 10 }, (_, i) => 10 - i);
  expect(spread(list)).toEqual({ p50: 6, p90: 10, of: 10 });
  expect(spread([])).toBeUndefined();
  expect(middle([3, 1, 2])).toBe(2);
});

it('leaves out what the service did not report', () => {
  const reply = { text: 'Yes', ms: 50, marks: [[10, 3]] as [number, number][] };
  expect(summarize([reply], [])).toEqual({
    firstWordMs: { p50: 10, p90: 10, of: 1 },
    endMs: { p50: 50, p90: 50, of: 1 },
  });
  expect(
    summarize([{ ...reply, reasoning: 30, effort: 'low' }], [40])
  ).toMatchObject({
    effort: ['low'],
    firstControlMs: { p50: 40 },
    reasoningTokens: { p50: 30, p90: 30, of: 1 },
  });
});
