import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { jsLiteral } from './js-literal';
import { createRuntime } from './runtime';

const MARKS = 'one\u2028two\u2029three';

test('a literal escapes the separators JSON leaves alone, and keeps its value', () => {
  const text = jsLiteral([MARKS, 'quote " \\ slash', 1.5, true]);
  expect(text).not.toMatch(/[\u2028\u2029]/);
  expect(JSON.parse(text)).toEqual([MARKS, 'quote " \\ slash', 1.5, true]);
});

test('ordinary text is written exactly as JSON', () => {
  for (const value of ['', '<b>&</b>', 'é 😀', 0, -1.25, false, []])
    expect(jsLiteral(value)).toBe(JSON.stringify(value));
});

test.each(['1e999', '-1e999', '[1, 1e999]', 'Math.min(1e999, 5)'])(
  'the number in %s is refused, and not written as null',
  (value) => {
    const block = (code: string) =>
      `:::jsx\nfunction Answer() {\n  return <stack>\n<text>{String(${code})}</text>\n</stack>\n}\n:::\n`;
    expect(() => compileAnswerUi(block(value))).toThrow('Number too large');
    expect(compileAnswerUi(block(value.replace('e999', 'e308')))).toHaveLength(1);
  }
);

test('the separators survive compilation and restored state', async () => {
  const programs = compileAnswerUi(
    [
      ':::jsx',
      'function Answer() {',
      `  const [note, setNote] = useState('${MARKS}')`,
      '  return (',
      '    <stack>',
      '      <text>{note}</text>',
      '      <text>{`' + MARKS + ' ${note}`}</text>',
      '    </stack>',
      '  )',
      '}',
      ':::',
      '',
    ].join('\n')
  );
  for (const { source } of programs) expect(source).not.toMatch(/[\u2028\u2029]/);
  const engine = await createRuntime();
  const first = engine.open();
  const second = engine.open();
  try {
    let frame;
    for (const program of programs) frame = first.install(program);
    expect(JSON.stringify(frame)).toContain(MARKS);
    expect(first.checkpoint().state).toEqual([MARKS]);
    second.restore(first.checkpoint(), programs);
    expect(second.checkpoint().state).toEqual([MARKS]);
  } finally {
    first.dispose();
    second.dispose();
  }
});
