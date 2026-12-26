import { beforeAll, expect, test } from 'vitest';
import retreat from '../demo/retreat.txt?raw';
import { createCompiler } from './compiler';
import type { Program } from './protocol';
import { createRuntime } from './runtime';

function compile(source: string, mode: 'live' | 'live-full' = 'live') {
  const result: Program[] = [];
  const compiler = createCompiler((p) => result.push(p), mode);
  for (const ch of source) compiler.push(ch);
  compiler.finish();
  return result;
}
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});

test('a compiler whose caller names no mode copies nothing from the source', () => {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p));
  expect(() =>
    compiler.push('<stack>\n<text value={globalThis.secret} />\n</stack>\n')
  ).toThrow();
  expect(programs).toEqual([]);
});

test('the live compiler emits one bootstrap and only the next component thereafter', () => {
  const next = compile(retreat);
  expect(next[0].kind).toBe('init');
  for (const p of next.slice(1)) {
    expect(p.kind).toBe('append');
    expect(p.source).not.toContain('useState');
    expect(p.source).not.toContain('People');
  }
  expect(next[5].source).not.toContain('Three-day costs');
  const bytes = (programs: Program[]) => JSON.stringify(programs).length;
  expect(bytes(next)).toBeLessThan(bytes(compile(retreat, 'live-full')) / 2);
});

test('all visible prefixes and edits match fresh runtimes for the same live source', () => {
  const before = engine.open(),
    after = engine.open();
  try {
    const full = compile(retreat, 'live-full');
    for (const [i, p] of compile(retreat).entries()) {
      expect(after.install(p)).toEqual(before.install(full[i]));
      for (let j = 0; j <= Math.min(i, 2); j++) {
        const value = [10 + i, i % 3, i % 2][j];
        expect(after.input(i + 1, j, value)).toEqual(
          before.input(i + 1, j, value)
        );
      }
    }
  } finally {
    before.dispose();
    after.dispose();
  }
});

test('an edit before any calculations arrive feeds later declarations and every subsequent edit', () => {
  const [controls, formulas] = retreat.split(':::logic\nconst fare');
  const session = engine.open();
  const compiler = createCompiler((p) => session.install(p), 'live');
  try {
    compiler.push(controls);
    session.input(3, 0, 12);
    compiler.push(':::logic\nconst fare' + formulas);
    compiler.finish();
    expect(session.input(7, 1, 1).nodes[3]).toMatchObject({ value: '$4104' });
    expect(session.input(7, 2, 0).nodes[3]).toMatchObject({ value: '$3528' });
  } finally {
    session.dispose();
  }
});

test.each([
  'const [x,setX] = useState(1)',
  'const people = 1',
  'const x = setPeople(1)',
  'const x = unknown + 1',
  'let x = 2',
  'const x = document.body',
  '',
])('deferred calculations reject %s', (bad) => {
  const controls = retreat.split(':::logic\nconst fare')[0];
  expect(() =>
    compile(
      controls + ':::logic\n' + bad + '\n:::\n<text value="ok" />\n</stack>'
    )
  ).toThrow();
});
test('deferred declarations require an output before closing', () => {
  expect(() => compile(retreat.split('<metric')[0] + '</stack>')).toThrow();
});

test.each([
  '() => ({type:"text",value:123})',
  '() => { throw Error() }',
  'broken syntax',
  's=>{s.set_v0(99);return null}',
])(
  'a rejected append preserves earlier edits and bindings for retry (%s)',
  (source) => {
    const session = engine.open();
    const p = compile(retreat);
    try {
      session.install(p[0]);
      session.input(1, 0, 12);
      session.install(p[1]);
      session.input(2, 1, 1);
      expect(() => session.install({ ...p[2], source })).toThrow();
      expect(session.install(p[2]).nodes).toMatchObject([
        { value: 12 },
        { value: 1 },
        { value: 1 },
      ]);
      session.input(3, 2, 0);
      expect(session.install(p[3]).nodes[3]).toMatchObject({ value: '$3528' });
    } finally {
      session.dispose();
    }
  }
);

test('rejects skipped or repeated appends, changed formats and oversized cumulative source', () => {
  const session = engine.open();
  const p = compile(retreat);
  try {
    expect(() => session.install(p[1])).toThrow();
    session.install(p[0]);
    expect(() => session.install(p[2])).toThrow();
    expect(() => session.install(compile(retreat, 'live-full')[1])).toThrow();
    expect(() =>
      session.install({ ...p[1], source: p[1].source.padEnd(98304) })
    ).toThrow();
    session.install(p[1]);
    expect(() => session.install(p[1])).toThrow();
  } finally {
    session.dispose();
  }
});

test('a series of individually valid components is still bounded by total frame size', () => {
  const text = 'a'.repeat(1024);
  const rows = JSON.stringify(
    Array(64).fill(['a'.repeat(120), 'b'.repeat(120)])
  );
  const p = compile(
    [
      ':::logic',
      `const rows = ${rows}`,
      ':::',
      '<stack>',
      `<text value="${text}" />`,
      ...Array(5).fill('<table rows={rows} />'),
      '</stack>',
    ].join('\n')
  );
  const session = engine.open();
  try {
    p.slice(0, 5).forEach((next) => session.install(next));
    expect(() => session.install(p[5])).toThrow('Frame too large');
  } finally {
    session.dispose();
  }
});
