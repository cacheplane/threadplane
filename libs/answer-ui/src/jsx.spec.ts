import { test, expect, beforeAll } from 'vitest';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import { createFrameDelivery } from './delivery';
import { validateFrame, acceptsInput, type Frame } from './protocol';
import stepper from '../demo/stepper.txt?raw';
import bars from '../demo/bars.txt?raw';
import bounce from '../demo/bounce.txt?raw';
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
function items(f: Frame, i: number) {
  const node = f.nodes[i];
  if (node.type !== 'view') throw Error('Missing view');
  return node.items;
}
test('a closed custom component works inside an unfinished Answer', () => {
  const parts: Program[] = [];
  const c = createCompiler((p) => parts.push(p));
  const a = engine.open(),
    b = engine.open();
  try {
    const split = stepper.indexOf('      <text tone');
    for (const ch of stepper.slice(0, split)) c.push(ch);
    expect(parts).toHaveLength(1);
    const first = a.install(parts[0]);
    expect(items(first, 0)[2].text).toBe('3 seats');
    a.input(1, 0, 4);
    a.input(1, 0, 4);
    b.restore(a.checkpoint(), parts);
    c.push(stepper.slice(split));
    c.finish();
    expect(parts).toEqual(compileAnswerUi(stepper));
    expect(parts).toHaveLength(3);
    b.install(parts[1]);
    expect(JSON.stringify(b.install(parts[2]))).toContain('$96.00');
    expect(b.inputMessage(3, 0, 2)).toMatchObject({ indices: [0, 2] });
    expect(b.trace()?.evaluated).toEqual([0, 2]);
    for (let i = 0; i < 3; i++) b.input(3, 0, 2);
    const f = b.input(3, 0, 4);
    expect(items(f, 0)[2].text).toBe('2 seats');
    expect(acceptsInput(f.nodes[0], 3)).toBe(false);
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('a condition or a list among the parts is ready when its own last line is', () => {
  const parts: Program[] = [];
  const c = createCompiler((p) => parts.push(p));
  const source = `:::jsx
function Answer() {
  const [n, setN] = useState(1)
  const names = ["a", "b"]
  function more() {
    setN(n + 1)
  }
  return (
    <stack>
      {n > 0 && (
        <button onPress={() => {
          more()
        }}>More</button>
      )}
      {names.map(name => <text>{name + n}</text>)}
      <text>{n}</text>
    </stack>
  )
}
:::`;
  const ready: [string, number][] = [];
  for (const line of source.split('\n')) {
    const before = parts.length;
    c.push(line + '\n');
    if (parts.length > before) ready.push([line.trim(), parts.length]);
  }
  c.finish();
  expect(ready).toEqual([
    [')}', 1],
    ['{names.map(name => <text>{name + n}</text>)}', 2],
    ['<text>{n}</text>', 3],
  ]);
  // The same programs as for the whole source at once.
  expect(parts).toEqual(compileAnswerUi(source));
});
test('braces inside handlers do not use up the early parts of a long answer', () => {
  const guards = Array.from(
    { length: 7 },
    (_, i) => `if (n > ${i}) {\nsetN(${i})\n}\n`
  ).join('');
  const buttons = Array.from(
    { length: 20 },
    (_, i) => `<button onPress={() => {\n${guards}}}>Go ${i}</button>\n`
  );
  let ready = 0;
  const c = createCompiler(() => ready++);
  c.push(
    ':::jsx\nfunction Answer() {\nconst [n, setN] = useState(0)\nreturn (\n<stack>\n'
  );
  for (const [i, button] of buttons.entries()) {
    c.push(button);
    expect(ready).toBe(i + 1);
  }
  c.push('</stack>\n)\n}\n:::\n');
  c.finish();
});
test('a late condition is on time behind many lines that end a statement in a handler', () => {
  const guards = Array.from({ length: 90 }, (_, i) => `if (n > ${i}) { setN(${i}) }\n`);
  const parts: Program[] = [];
  const c = createCompiler((p) => parts.push(p));
  c.push(':::jsx\nfunction Tag({ name }) {\nreturn <stack><text>{name}</text></stack>\n}\nfunction Answer() {\nconst [n, setN] = useState(0)\nreturn (\n<stack>\n');
  // A brace in a text is none of the program's.
  c.push('<button onPress={() => { setN(1) }}>{"Open }"}</button>\n');
  c.push(`<button onPress={() => {\n${guards.join('')}}}>Go</button>\n`);
  expect(parts).toHaveLength(2);
  c.push('{n > 1 && (\n<row>\n<Tag name={n} />\n</row>\n)}\n');
  expect(parts).toHaveLength(3);
  c.push('</stack>\n)\n}\n:::\n');
  c.finish();
});
test('a quote in the words of a text does not hold back a later condition', () => {
  const parts: Program[] = [];
  const c = createCompiler((p) => parts.push(p));
  c.push(':::jsx\nfunction Answer() {\nconst [n, setN] = useState(2)\nreturn (\n<stack>\n');
  c.push('<text>A 5" pipe: {n + " m"}</text>\n');
  expect(parts).toHaveLength(1);
  c.push('{n > 1 && (\n<text>Long</text>\n)}\n');
  expect(parts).toHaveLength(2);
  c.push('</stack>\n)\n}\n:::\n');
  c.finish();
});
test('each mapped bar has a separate closure and replay preserves the selection', () => {
  const ps = compileAnswerUi(bars);
  const a = engine.open(),
    b = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    const f = a.input(3, 0, 6);
    expect(items(f, 0)[5]).toMatchObject({ fill: 'signal' });
    expect(JSON.stringify(f)).toContain('Thu · 132 trips');
    expect(b.restore(a.checkpoint(), ps)).toEqual(f);
    expect(b.inputMessage(3, 0, 3)).toMatchObject({ indices: [0, 1] });
    expect(b.checkpoint().state).toEqual([0]);
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('a model clock advances a ball and stops on pause or reset', () => {
  const ps = compileAnswerUi(bounce),
    a = engine.open(),
    b = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    a.input(4, 0, 2);
    expect(a.clocks()).toMatchObject([{ id: 1, ms: 50 }]);
    for (let i = 0; i < 20; i++) a.tick(4, 1);
    expect(a.trace()?.evaluated).toEqual([1, 2]);
    const f = b.restore(a.checkpoint(), ps);
    expect(items(f, 1).at(-1)).toMatchObject({ cy: 15 });
    b.input(4, 0, 2);
    expect(b.clocks()).toEqual([]);
    expect(items(b.input(4, 0, 3), 1).at(-1)).toMatchObject({ cy: 162 });
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('nested components can accept children and close over the latest state', () => {
  const programs = compileAnswerUi(`:::jsx
function Card({ children }) { return <box>{children}</box> }
function Action({ change }) { return <Card><button onPress={change}>Increase</button></Card> }
function Answer() {
 const [n,write]=useState(1)
 return <stack>
   <Action change={() => write(n + 1)} />
   <text>{n}</text>
 </stack>
}
:::`);
  const session = engine.open();
  try {
    programs.forEach((p) => session.install(p));
    session.input(2, 0, 2);
    expect(items(session.input(2, 0, 2), 1)[0].text).toBe('3');
  } finally {
    session.dispose();
  }
});
test('rapid presses stay ordered and a queued press cannot target a different labeled action', () => {
  const reasons: unknown[] = [];
  const delivery = createFrameDelivery(
    () => undefined,
    (reason) => reasons.push(reason)
  );
  const frame = (label: string): Frame => ({
    revision: 1,
    nodes: [
      {
        type: 'view',
        items: [{ tag: 'button', press: true, label, text: label, depth: 0 }],
      },
    ],
  });
  delivery.publish(frame('Add'));
  expect(delivery.enqueue(0, 1)).toBe(true);
  expect(delivery.enqueue(0, 1)).toBe(true);
  expect(delivery.take()).toEqual([0, 1]);
  delivery.publish(delivery.reconcile(frame('Remove'), true));
  expect(delivery.take()).toBeUndefined();
  expect(reasons).toEqual([{ code: 'stale-input', index: 0, revision: 1 }]);
  delivery.dispose();
});
test('rejects unsafe JSX, incomplete answers and invalid display lists', () => {
  for (const x of [
    '<script />',
    '<text style="x">X</text>',
    '<box {...props} />',
    '<svg onLoad={reset} />',
    '<text>{window.name}</text>',
    '<Missing />',
  ])
    expect(() =>
      compileAnswerUi(stepper.replace(/<Stepper value=.*\/>/, x))
    ).toThrow();
  expect(() => compileAnswerUi(stepper.slice(0, -12))).toThrow();
  for (const item of [
    { tag: 'circle', depth: 0, r: 1, cx: 1, cy: 1 },
    { tag: 'button', depth: 1, text: 'X' },
    { tag: 'text', depth: 0, text: 'X', style: 'x' },
  ])
    expect(() =>
      validateFrame({ revision: 1, nodes: [{ type: 'view', items: [item] }] })
    ).toThrow();
});
