import { beforeAll, describe, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { view, viewChange, viewKey, viewPointer } from './primitives';
import type { Frame } from './protocol';
import { createRuntime } from './runtime';
import {
  isPointerMove,
  itemsMost,
  readCode,
  slots,
  viewPosition,
} from './view/codes';
import { pathLimits } from './view/path';

// How much one drawing holds, and what an answer hears when that is not enough.
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
type Item = Record<string, unknown>;
const items = (frame: { nodes: unknown[] }, index = 0) => (frame.nodes[index] as { items: Item[] }).items;
function open(child: string, setup = '') {
  const guest = engine.open();
  const source = `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(0)\n${setup}\nreturn <stack>\n${child}\n</stack>\n}\n:::`;
  const frame = compileAnswerUi(source).map((p) => guest.install(p)).at(-1) as Frame;
  return { guest, frame };
}
function draws(child: string, setup = '') {
  const { guest, frame } = open(child, setup);
  guest.dispose();
  return items(frame);
}
const refusal = (child: string, setup = '') => {
  try {
    draws(child, setup);
  } catch (error) {
    return (error as Error).message;
  }
  return 'drawn';
};
const svg = (body: string) => `<svg width={360} height={200} label="A">${body}</svg>`;
const many = (count: number, one = '<circle cx={i} cy={n} r={3} />') =>
  `{Array.from({ length: ${count} }, (_, i) => ${one})}`;
const full =
  'Guest event failed: One child of the stack draws at most 512 things: every shape, text, group and control in it counts. Draw many small shapes as one path, or fewer of them';

describe('the shapes of a drawing', () => {
  test('come from several lists and groups', () => {
    expect(draws(svg(many(70) + many(70)))).toHaveLength(141);
    expect(draws(svg(`<g>${many(99)}</g><g>${many(99)}</g>`))).toHaveLength(201);
    // One of many lines, each with 17 digits, still fits in a frame.
    const lines = draws(svg(many(511, '<line x1={i / 7} y1={Math.sin(i) * 90 + 90} x2={i / 3} y2={Math.cos(i) * 90 + 90} stroke="ink" strokeWidth={0.6} />')));
    expect(lines).toHaveLength(itemsMost);
    expect(lines[2]).toMatchObject({ x1: 0.143, y1: 165.732, x2: 0.333 });
  });
  test('say how many there may be when there are too many', () => {
    expect(refusal(svg(many(512)))).toBe(full);
    // As lists of nothing do, which would only cost time.
    expect(refusal(svg('{Array.from({ length: 5 }, () => Array(512).fill(null))}'))).toBe(full);
  });
  test.each([65, 81])('a polygon with two %i-point boundaries keeps every point in a closed path', (count) => {
    const setup = `const top = Array.from({length:${count}}, (_, i) => [i, 0])
const bottom = Array.from({length:${count}}, (_, i) => [${count - 1}-i, i===0 || i===${count - 1} ? 0.00001 : n])`;
    const { guest, frame } = open(
      '<input type="range" label="Height" min={0} max={10} step={1} value={n} onChange={setN} />' +
      svg('{n>0 && <polygon points={top.concat(bottom)} fill="signal" />}'),
      setup
    );
    try {
      const next = guest.input(frame.revision, 0, viewChange(0, 5));
      const path = items(next, 1).at(-1);
      expect(path).toMatchObject({ tag: 'path', fill: 'signal' });
      expect(path).not.toHaveProperty('points');
      expect(path).not.toHaveProperty('stroke');
      const upper = Array.from({ length: count }, (_, i) => [i, 0]);
      const lower = upper.map(([x]) => [x, x === 0 || x === count - 1 ? 0 : 5]).reverse();
      expect(path?.d).toBe('M' + [...upper, ...lower].map((point) => point.join(' ')).join('L') + 'Z');
    } finally {
      guest.dispose();
    }
  });
  test('a dense polygon fits at drawing precision even when raw coordinates would fill a text', () => {
    const [, shape] = draws(svg('<polygon points={points} fill="signal" />'),
      'const points = Array.from({length:512}, (_, i) => [100+80*Math.cos(i*Math.PI/256),100+80*Math.sin(i*Math.PI/256)])');
    expect(shape.tag).toBe('path');
    expect(String(shape.d).split('L')).toHaveLength(512);
    expect(String(shape.d)).toMatch(/^M180 100L.*Z$/);
  });
  test('a sampled wave keeps every point in an open path as the frequency changes', () => {
    const { guest, frame } = open(
      '<input type="range" label="Frequency" min={0} max={4} step={1} value={n} onChange={setN} />' +
      svg('<polyline points={points} stroke="signal" strokeWidth={2} arrow="end" cap="round" dash={3} />'),
      'const points = Array.from({length:241}, (_, i) => [i, 80 - 30*Math.cos(n*Math.PI*i/120)])'
    );
    try {
      const before = items(frame, 1)[1];
      expect(before).toMatchObject({ tag: 'path', stroke: 'signal', strokeWidth: 2, arrow: 'end', cap: 'round', dash: 3 });
      expect(before).not.toHaveProperty('points');
      expect(before).not.toHaveProperty('fill');
      expect(before.d).toMatch(/^M0 50L1 50L.*L240 50$/);
      const next = guest.input(frame.revision, 0, viewChange(0, 2));
      const wave = Array.from({ length: 241 }, (_, i) =>
        i + ' ' + Math.round((80 - 30 * Math.cos(2 * Math.PI * i / 120)) * 1000) / 1000);
      expect(items(next, 1)[1].d).toBe('M' + wave.join('L'));
    } finally {
      guest.dispose();
    }
  });
  test('only polylines above 128 points use a path and the limit is 512', () => {
    const line = (length: number, extra = '') =>
      svg(`<polyline stroke="ink" points={Array.from({length:${length}}, (_, i) => [i, i])${extra}} />`);
    expect(draws(line(128))[1].tag).toBe('polyline');
    expect(draws(line(129))[1].tag).toBe('path');
    expect(String(draws(line(512))[1].d).split('L')).toHaveLength(512);
    expect(refusal(line(512, '.concat([[512, 512]])'))).toMatch(/polyline has 513 points.*at most 512/);
  });
  test.each(['polygon', 'polyline'])('a dense %s still requires numeric pairs, bounded coordinates and paint', (tag) => {
    const shape = (point: string, paint = 'stroke="ink"') =>
      svg(`<${tag} points={Array.from({length:162}, (_,i)=>${point})} ${paint} />`);
    expect(refusal(shape('[i, 1, 2]'))).not.toBe('drawn');
    expect(refusal(shape('[i, "4"]'))).not.toBe('drawn');
    expect(refusal(shape('[i, 5000]'))).not.toBe('drawn');
    expect(refusal(shape('[i, 4096.0001]'))).not.toBe('drawn');
    expect(refusal(shape('[i, 1]', ''))).not.toBe('drawn');
    if (tag === 'polyline') expect(refusal(shape('[i, 1]', 'stroke="ink" fill="tint"'))).toMatch(/nothing inside to fill/);
    expect(draws(shape('[i, i % 3]', 'stroke="ink" fill="none"'))[1])
      .toMatchObject({ tag: 'path', stroke: 'ink' });
  });
  test('and so do the frame and a list', () => {
    const words = many(60, '<text x={1} y={i}>{"w".repeat(1000)}</text>');
    expect(refusal(`<stack>${svg(words)}${svg(words)}</stack>`)).toMatch(/^Frame too large: .* at most 65,536 characters/);
    expect(refusal(svg(many(600)))).toMatch('a new list has 0 to 512 entries, and this asks for 600');
    expect(refusal(Array(33).fill('<text>a</text>').join('\n'))).toBe('The outer stack takes at most 32 elements, and this has more');
  });
});

describe('a person', () => {
  const last = (one: string) => svg(many(300) + one);
  test('presses, drags and points at any of them', () => {
    const { guest } = open(svg(many(400, '<rect x={i % 20 * 18} y={Math.floor(i / 20) * 10} width={16} height={8} fill={i === n ? "signal" : "muted"} label={"Seat " + i} onPress={() => setN(i)} />')));
    // The code of a press is its place, from one.
    expect(items(guest.input(1, 0, 378))[377]).toMatchObject({ label: 'Seat 376', fill: 'signal' });
    guest.dispose();
    const drag = open(last('<circle cx={n} cy={50} r={9} label="Foot" onDrag={(x) => setN(x)} />'));
    expect(items(drag.guest.input(1, 0, viewPointer(301, 'move', 40, 60)))[301].cx).toBe(40);
    expect(items(drag.guest.input(1, 0, viewKey(301, 'ArrowRight')))[301].cx).toBe(41);
    drag.guest.dispose();
    const keys = open(last('<rect x={0} y={0} width={9} height={9} label="Pad" onKey={(key) => setN(key === "Home" ? 7 : 0)} />'));
    expect(items(keys.guest.input(1, 0, viewKey(301, 'Home')))[1].cy).toBe(7);
    keys.guest.dispose();
  });
  test('writes in a field after them', () => {
    const { guest } = open(`<box>${last('')}<input type="text" label="Name" value={name} onChange={setName} /></box>`, 'const [name, setName] = useState("")');
    expect(items(guest.input(1, 0, { item: 302, text: 'Ada' }))[302].text).toBe('Ada');
    guest.dispose();
  });
  test.each([
    ['input', '<input type="range" label="N" min={0} max={9} value={n} onChange={setN} />'],
    ['choice', '<choice label="N" options={["a", "b"]} value={n} onChange={setN} />'],
    ['chart', '<chart kind="bar" label="N" labels={["a", "b"]} values={[1, 2]} mark={n} onMark={setN} />'],
    ['player', '<player step={n} count={3} onChange={setN} />'],
  ])('uses a control before them, and an answer with a %s after them hears why not', (tag, control) => {
    expect(draws(`<box>${control}${last('')}</box>`)).toHaveLength(303);
    expect(refusal(`<box>${last('')}${control}</box>`)).toBe(
      `Guest event failed: A control must be among the first 128 things of its child of the stack: put this ${tag} before the drawing, or directly under the outer stack`
    );
    // What only shows something may be anywhere.
    const { guest, frame } = open(`<box>${control}</box>`);
    const [box, own] = items(frame);
    const dots = Array.from({ length: slots }, () => ({ tag: 'text', depth: 1, text: 'a' }));
    expect(view.safeParse({ type: 'view', items: [box, own, ...dots] }).success).toBe(true);
    expect(view.safeParse({ type: 'view', items: [box, ...dots, own] }).success).toBe(false);
    guest.dispose();
  });
});

test('a code of a press, a key or a point names any item, and is never the code of another', () => {
  for (const i of [0, 127, 128, 300, itemsMost - 1]) {
    expect(viewPosition(i + 1)).toBe(i);
    expect(viewPosition(viewKey(i, 'PageDown'))).toBe(i);
    expect(readCode(viewKey(i, 'PageDown'))).toEqual({ key: 'PageDown' });
    const code = viewPointer(i, 'move', 4096, 4096);
    expect(Number.isSafeInteger(code)).toBe(true);
    expect([viewPosition(code), isPointerMove(code), readCode(code)]).toEqual([i, true, { point: [4096, 4096] }]);
  }
  expect(() => viewKey(itemsMost, 'Home')).toThrow('Invalid item');
  expect(() => viewChange(slots, 1)).toThrow('Invalid view change');
});

describe('a path', () => {
  const path = (d: string) => svg(`<path d={${d}} stroke="ink" />`);
  test('holds a fine grid and a curve of many points', () => {
    const grid = 'Array.from({ length: 101 }, (_, i) => "M" + (10 + i * 3) + " 4V104").join("")';
    expect(draws(path(grid))[1].d).toMatch(/M310 4V104$/);
    const curve = '"M" + Array.from({ length: 512 }, (_, i) => [(i * 0.7).toFixed(2), (100 + Math.sin(i / 9) * 90).toFixed(2)].join(" ")).join("L")';
    expect(draws(path(curve))[1].d).toMatch(/^M0 100L0.7 109.98L/);
  });
  test('says how long it may be', () => {
    expect(pathLimits).toMatchObject({ steps: 1000, length: 12000 });
    expect(refusal(path('"M0 0" + "l1 1".repeat(1000)'))).toBe('Guest event failed: path d has 1001 steps, and one path takes at most 1000: draw it as several paths');
    expect(refusal(path('"M0 0" + "c1000.111 1000.111 1000.111 1000.111 1000.111 1000.111".repeat(250)'))).toBe(
      'Guest event failed: path d has 13504 characters, and one path takes at most 12000: draw it as several paths'
    );
    expect(refusal(path('"M0 0" + "l1 1".repeat(5000)'))).toMatch('one text holds at most 16,384 characters');
  });
});
