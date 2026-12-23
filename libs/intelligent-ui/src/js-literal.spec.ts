import { expect, test } from 'vitest';
import { compileAnswer } from './compiler-api';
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

test('the separators survive compilation and restored state', async () => {
  const programs = compileAnswer(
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
