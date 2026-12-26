import { beforeAll, expect, test } from 'vitest';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import quote from '../demo/early.txt?raw';
import { readAnswerUiStream } from './index';
import { program, validTransition } from './protocol';
import { quoteSource } from '../e2e/local-workloads';
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const prefix = quote.slice(0, quote.indexOf('  const [rush'));
test('an unfinished hook can accept edits and suspend before more state exists', async () => {
  const parts: Program[] = [];
  const compiler = createCompiler((p) => parts.push(p));
  const a = engine.open(),
    b = engine.open(),
    c = engine.open();
  try {
    for (const ch of prefix.trimEnd()) compiler.push(ch);
    expect(parts).toHaveLength(0);
    compiler.push('\n');
    expect(parts).toHaveLength(1);
    expect(a.install(parts[0]).nodes[0]).toMatchObject({
      type: 'slider',
      label: 'Copies',
      value: 10,
    });
    a.input(1, 0, 40);
    expect(a.checkpoint().state).toEqual([40]);
    expect(a.trace()?.formulas).toBe(0);
    b.restore(a.checkpoint(), parts);
    for (const ch of quote.slice(prefix.length)) compiler.push(ch);
    compiler.finish();
    expect(parts).toEqual(compileAnswerUi(quote));
    expect(parts).toHaveLength(4);
    const wire = [
      ...parts.map((program) => ({ type: 'program', program })),
      { type: 'done', revision: 4 },
    ];
    const decoded: Program[] = [];
    const body = new Response(
      wire.map((x) => JSON.stringify(x) + '\n').join('')
    ).body;
    if (!body) throw Error('Missing stream');
    await readAnswerUiStream(body, (e) => {
      if (e.type === 'program') decoded.push(e.program);
    });
    expect(decoded).toEqual(parts);
    const original = b.input(1, 0, 41).nodes[0];
    const complete = decoded
      .slice(1)
      .map((p) => b.install(p))
      .at(-1);
    expect(complete?.nodes[0]).toBe(original);
    expect(complete?.nodes[2]).toMatchObject({ value: '$123' });
    expect(b.input(4, 1, 1).nodes[2]).toMatchObject({ value: '$141' });
    expect(b.trace()).toMatchObject({ derived: 2, formulas: 3 });
    expect(b.checkpoint().state).toEqual([41, 1]);
    expect(c.restore(b.checkpoint(), parts).nodes[2]).toMatchObject({
      value: '$141',
    });
    expect(c.input(4, 0, 10).nodes[2]).toMatchObject({ value: '$48' });
  } finally {
    a.dispose();
    b.dispose();
    c.dispose();
  }
});
test('a completed quote matches ordinary useState after an early edit and a restore', () => {
  const run = (early: boolean) => {
    const ps = compileAnswerUi(quoteSource(early));
    const a = engine.open(),
      b = engine.open();
    try {
      a.install(ps[0]);
      const slider = a.input(1, 0, 20);
      const more = ps.slice(1).map((p) => a.install(p));
      const tick = a.input(4, 1, 1);
      const after = b.restore(a.checkpoint(), ps);
      return { slider, more, tick, after, edit: b.input(4, 0, 35) };
    } finally {
      a.dispose();
      b.dispose();
    }
  };
  expect(run(true)).toEqual(run(false));
});
test('cannot complete the stream with a missing or out-of-order second program', async () => {
  const [first, second] = compileAnswerUi(quote);
  for (const programs of [
    [first],
    [first, { ...second, continuation: undefined }],
    [{ ...first, early: undefined }, second],
  ]) {
    const wire = [
      ...programs.map((program) => ({ type: 'program', program })),
      { type: 'done', revision: programs.length },
    ];
    const body = new Response(
      wire.map((x) => JSON.stringify(x) + '\n').join('')
    ).body;
    if (!body) throw Error('Missing stream');
    const seen: string[] = [];
    await expect(
      readAnswerUiStream(body, (event) => seen.push(event.type))
    ).rejects.toThrow();
    expect(seen).toEqual(['program']);
  }
});
test('callbacks and clocks mount only once the hook is complete', () => {
  const ps = compileAnswerUi(
    quote.replace(
      '  const printCost',
      '  useEffect(()=>clock.every(100,()=>setCopies(n=>n+1)),[])\n  const printCost'
    )
  );
  const a = engine.open();
  try {
    a.install(ps[0]);
    a.input(1, 0, 12);
    expect(a.clocks()).toEqual([]);
    ps.slice(1).forEach((p) => a.install(p));
    expect(a.clocks()).toMatchObject([{ id: 1, ms: 100 }]);
    a.tick(4, 1);
    expect(a.checkpoint().state).toEqual([13, 0]);
  } finally {
    a.dispose();
  }
});
test('normalizes quoted integer bounds on a streamed secondary slider', () => {
  expect(() =>
    compileAnswerUi(
      quote.replace(
        '<toggle label="Rush"',
        '<slider label="Rush" min="1e0" max="30"'
      )
    )
  ).toThrow();
  const ps = compileAnswerUi(
    quote.replace(
      '<toggle label="Rush"',
      '<slider label="Rush" min="0" max="30"'
    )
  );
  const a = engine.open();
  try {
    a.install(ps[0]);
    expect(a.install(ps[1]).nodes[1]).toMatchObject({ min: 0, max: 30 });
  } finally {
    a.dispose();
  }
});
test('invalid continuation does not damage an edited slider', () => {
  const ps = compileAnswerUi(quote);
  const a = engine.open();
  try {
    a.install(ps[0]);
    a.input(1, 0, 12);
    expect(() => a.install({ ...ps[1], source: 'invalid' })).toThrow();
    expect(a.input(1, 0, 13).nodes[0]).toMatchObject({ value: 13 });
    expect(() =>
      a.install({
        ...ps[1],
        continuation: ps[1].continuation?.replace('Copies', 'Wrong'),
      })
    ).toThrow();
    expect(a.checkpoint().state).toEqual([13]);
    a.install(ps[1]);
    expect(a.checkpoint().state).toEqual([13, 0]);
    expect(program.safeParse({ ...ps[1], revision: 3 }).success).toBe(false);
    expect(validTransition(ps[1], { ...ps[1], revision: 3 })).toBe(false);
  } finally {
    a.dispose();
  }
});
test('requires a complete, unambiguous literal control and closed program', () => {
  for (const x of [
    'min: Math.floor(1)',
    'min: 25',
    'min: 0, min: 1',
    'foo: 1',
    'min: 1, onChange: evil',
    '...options',
  ])
    expect(() => compileAnswerUi(quote.replace('min: 1', x))).toThrow();
  expect(() => compileAnswerUi(prefix)).toThrow();
  expect(() =>
    compileAnswerUi(quote.replace('= useQuote()', '= useOther()'))
  ).toThrow();
  expect(() =>
    compileAnswerUi(quote.replace(/<toggle[^]*<\/stack>/, '</stack>'))
  ).toThrow();
});
