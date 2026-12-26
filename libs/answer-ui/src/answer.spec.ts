import { beforeAll, expect, test } from 'vitest';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import { validateFrame, type Program } from './protocol';

const start =
  [
    ':::logic',
    'const [n, setN] = useState(3)',
    ':::',
    '<stack>',
    '<slider label="Servings" min={1} max={12} value={n} onChange={v => setN(v)} />',
  ].join('\n') + '\n';
const end = '<table rows={[["Flour", n * 75 + " g"]]} />\n</stack>';
function compile(...chunks: string[]) {
  const result: Program[] = [];
  const compiler = createCompiler((program) => result.push(program), 'recording');
  chunks.forEach(compiler.push);
  compiler.finish();
  return result;
}

test('publishes a control before the stack closes and holds partial callbacks', () => {
  const programs: Program[] = [];
  const c = createCompiler((p) => programs.push(p), 'recording');
  c.push(start.slice(0, -4));
  expect(programs).toHaveLength(0);
  c.push(start.slice(-4));
  expect(programs.map((p) => p.revision)).toEqual([1]);
  c.push(end);
  c.finish();
  expect(programs.map((p) => p.revision)).toEqual([1, 2]);
});

test('programs are independent of network chunk boundaries', () => {
  const source = start + end;
  const expected = compile(source);
  for (let i = 0; i < source.length; i++)
    expect(compile(source.slice(0, i), source.slice(i))).toEqual(expected);
  expect(compile(...source)).toEqual(expected);
});

test.each([
  '<img src="x" />',
  '<slider {...props} />',
  '<text value={n} onClick={alert} />',
  '<text value={n} /> trailing',
  '<table rows={',
  '<text value={n} value="x" />',
])('rejects a malformed or unknown node %s', (bad) => {
  expect(() => compile(start + bad + '\n</stack>')).toThrow();
});

test('never repairs unfinished syntax into executable logic', () => {
  expect(() => compile(start)).toThrow();
  expect(() => compile(':::logic\nconst a = 2')).toThrow();
  expect(() => compile('x'.repeat(65537))).toThrow();
});

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const session = () => engine.open();

test('never mounts a slider with a missing callback', () => {
  const r = session();
  try {
    const [bad] = compile(start.replace('v => setN(v)', 'undefined'), end);
    expect(() => r.install(bad)).toThrow();
  } finally {
    r.dispose();
  }
});

test('a failed callback discards the mutated guest', () => {
  const r = session();
  try {
    const [first] = compile(
      start.replace('v => setN(v)', 'v => { setN(v); throw Error() }'),
      end
    );
    r.install(first);
    expect(() => r.input(1, 0, 6)).toThrow('Guest event failed');
    expect(() => r.input(1, 0, 5)).toThrow('Invalid input');
  } finally {
    r.dispose();
  }
});

test('bounded synchronous work is interrupted and a fresh revision can still run', () => {
  const r = session();
  try {
    const [slow] = compile(
      start.replace(
        'useState(3)',
        'useState((()=>{for(let i=0;i<100000000;i++){}return 3})())'
      ),
      end
    );
    expect(() => r.install(slow)).toThrow('QuickJS work limit exceeded');
    expect(r.install(compile(start, end)[0]).nodes[0]).toMatchObject({
      value: 3,
    });
  } finally {
    r.dispose();
  }
});
test('the first table already sees the edit, with no stale closure on the next event', () => {
  const [first, second] = compile(start, end);
  const r = session();
  try {
    expect(r.install(first).nodes[0]).toMatchObject({ value: 3 });
    expect(r.input(1, 0, 7).nodes[0]).toMatchObject({ value: 7 });
    expect(r.install(second).nodes[1]).toMatchObject({
      rows: [['Flour', '525 g']],
    });
    expect(() => r.input(1, 0, 9)).toThrow();
    expect(() => r.install(first)).toThrow();
    expect(() => r.input(2, 0, 99)).toThrow();
    expect(r.input(2, 0, 8).nodes[1]).toMatchObject({
      rows: [['Flour', '600 g']],
    });
  } finally {
    r.dispose();
  }
  expect(() => r.install(first)).toThrow();
});
test('a rejected revision preserves the previous program and isolates answers', () => {
  const [first] = compile(start, end);
  const r = session(),
    other = session();
  try {
    r.install(first);
    r.input(1, 0, 6);
    expect(() =>
      r.install(compile(start, '<text value={missing} />\n</stack>')[1])
    ).toThrow();
    expect(r.input(1, 0, 4).nodes[0]).toMatchObject({ value: 4 });
    expect(other.install(first).nodes[0]).toMatchObject({ value: 3 });
  } finally {
    r.dispose();
    other.dispose();
  }
});
test('guest cannot reach browser globals', () => {
  const r = session();
  try {
    const [p] = compile(
      '<stack>\n<text value={[typeof fetch,typeof document,typeof postMessage].join(",")} />\n</stack>'
    );
    expect(r.install(p).nodes[0]).toMatchObject({
      value: 'undefined,undefined,undefined',
    });
  } finally {
    r.dispose();
  }
});
test('the host rejects extra effects and invalid values even from a compromised guest', () => {
  const base = { revision: 1, nodes: [{ type: 'text', value: 'Hi' }] };
  expect(validateFrame(base)).toEqual(base);
  expect(() =>
    validateFrame({
      ...base,
      nodes: [{ ...base.nodes[0], href: 'https://example.org' }],
    })
  ).toThrow();
  expect(() =>
    validateFrame({
      ...base,
      nodes: [{ type: 'slider', label: 'x', min: 1, max: 3, value: 4 }],
    })
  ).toThrow();
});
