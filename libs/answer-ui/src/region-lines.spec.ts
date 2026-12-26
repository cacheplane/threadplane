import { expect, test } from 'vitest';
import {
  applyCorrection,
  checkMessage,
  compileMessage,
  correctionRequest,
  createCompiler,
  type Program,
} from './compiler-api';
import { createBlockLines } from './block-lines';
import { createPartFeed } from './messages';

const sentence = 'A block in a message is plain JSX. Remove the ::: lines.';
const good = `function Answer() {
  const [n, setN] = useState(2)
  return (
    <stack>
      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />
      <text>{n * 2} in all</text>
    </stack>
  )
}`;
const fence = (source: string) =>
  'Before.\n\n```answer-ui-v1\n' + source + '\n```\n\nAfter.';
const wrapped = ':::jsx\n' + good + '\n:::';

test('every check says what is wrong with a block written as a standalone answer', () => {
  for (const [source, line] of [
    [wrapped, 1],
    ['  \n\n  ' + wrapped, 3],
    [':::logic\nconst [n, setN] = useState(2)\n:::\n<stack>\n</stack>', 1],
  ] as const) {
    const message = fence(source);
    expect(checkMessage(message).diagnostics).toEqual([
      { index: 0, line, message: sentence },
    ]);
    expect(() => compileMessage(message)).toThrow(sentence);
    expect(correctionRequest(message)?.input).toContain(
      `Line ${line}: ${sentence}`
    );
  }
  expect(applyCorrection(fence(wrapped), good)).toBe(fence(good));
  expect(checkMessage(fence(good)).diagnostics).toEqual([]);
});

test('a feed in the browser fails with the same sentence, as soon as the line is there', async () => {
  for (const phase of ['streaming', 'complete'] as const) {
    const feed = createPartFeed();
    feed.update({
      type: 'answer-ui',
      key: '0:0',
      index: 0,
      position: 1,
      epoch: 0,
      source: phase === 'streaming' ? ':::jsx\n' : wrapped,
      phase,
    });
    await expect(
      feed.source.open(() => undefined, new AbortController().signal)
    ).rejects.toThrow(sentence);
    feed.dispose();
  }
});

test('a stack with a name of its own is not taken for the answer while it arrives', () => {
  const source = `function Answer() {
  const head = (
    <stack>
      <text>Hi</text>
    </stack>
  )
  return (
    <stack>
      {head}
    </stack>
  )
}`;
  expect(checkMessage(fence(source)).diagnostics).toEqual([]);
  const programs: Program[] = [];
  const block = createBlockLines(createCompiler((p) => programs.push(p)));
  for (let end = 0; (end = source.indexOf('\n', end) + 1); )
    block.update(source.slice(0, end), false);
  block.update(source, true);
  expect(programs).toHaveLength(1);
});
