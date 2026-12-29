import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { mergeUpdate, validateFrame } from './protocol';
import { createRuntime } from './runtime';
import { viewPointer } from './view/codes';
import { readPath, writePath } from './view/path';

const engine = await createRuntime();
/** What an answer draws: the items of its view, the drawing first. */
function view(body: string) {
  const guest = engine.open();
  try {
    const [program] = compileAnswerUi(
      `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(30)\nconst list = [1]\nreturn <stack>\n${body}\n</stack>\n}\n:::`
    );
    const [node] = guest.install(program).nodes;
    if (node.type !== 'view') throw Error('Expected JSX');
    return node.items;
  } finally {
    guest.dispose();
  }
}
/** The shapes of a drawing. */
const draw = (shapes: string) =>
  view(`<svg width={200} height={200} label="Drawing">${shapes}</svg>`).slice(1);
const said = (cause: string) => expect.objectContaining({ cause });
/** A frame as a guest might give it, which only the validator has seen. */
const valid = (...items: object[]) =>
  validateFrame({
    revision: 1,
    nodes: [
      {
        type: 'view',
        items: [{ tag: 'svg', depth: 0, width: 9, height: 9, label: 'S' }, ...items],
      },
    ],
  });
const line = 'x1={0} y1={0} x2={50} y2={50} stroke="ink"';
const ends: [tag: string, props: string][] = [
  ['line', line],
  ['polyline', 'points={[[0, 0], [50, 0], [50, 50]]} stroke="ink"'],
  ['path', 'd="M 0 0 L 50 0" stroke="ink"'],
  ['arc', 'cx={50} cy={50} r={40} from={0} to={90}'],
];
const filled: [tag: string, props: string][] = [
  ['rect', 'x={1} y={1} width={5} height={5} fill="ink"'],
  ['circle', 'cx={5} cy={5} r={4} fill="ink"'],
  ['ellipse', 'cx={5} cy={5} rx={4} ry={2} fill="ink"'],
  ['polygon', 'points={[[0, 0], [50, 0], [50, 50]]} fill="ink"'],
  ['sector', 'cx={50} cy={50} r={40} from={0} to={90} fill="ink"'],
];

test('a group is a place, a turn and a size, and holds shapes, words and groups', () => {
  expect(
    draw(
      `<g x={10} y={20} rotate={30} scale={2} opacity={0.5}><circle cx={1} cy={1} r={1} fill="ink" /><text x={0} y={0}>a</text><g><line ${line} /></g></g>`
    )
  ).toEqual([
    { tag: 'g', depth: 1, x: 10, y: 20, rotate: 30, scale: 2, opacity: 0.5 },
    { tag: 'circle', depth: 2, fill: 'ink', cx: 1, cy: 1, r: 1 },
    { tag: 'text', depth: 2, text: 'a', x: 0, y: 0 },
    { tag: 'g', depth: 2 },
    { tag: 'line', depth: 3, stroke: 'ink', x1: 0, y1: 0, x2: 50, y2: 50 },
  ]);
});
test.each<[string, object]>([
  ['"translate(10,20)"', { x: 10, y: 20 }],
  ['"translate(10)"', { x: 10 }],
  ['"rotate(45)"', { rotate: 45 }],
  ['"rotate(45, 100, 50)"', { rotate: 45, cx: 100, cy: 50 }],
  ['"scale(2)"', { scale: 2 }],
  ['"scale(2,2)"', { scale: 2 }],
  ['"translate(10 20) rotate(30) scale(1.5)"', { x: 10, y: 20, rotate: 30, scale: 1.5 }],
  ['{`translate(${n + 5}, ${n}) rotate(${n * 3} 100 100)`}', { x: 35, y: 30, rotate: 90, cx: 100, cy: 100 }],
  ['{"rotate(" + n + ")"}', { rotate: 30 }],
  // One turn is no turn, and the short way round is the one that is kept.
  ['"rotate(400)"', { rotate: 40 }],
  ['"rotate(270)"', { rotate: -90 }],
  ['"rotate(360 10 10)"', {}],
  ['"translate(0,0) rotate(0) scale(1)"', {}],
  // In another order it is still one place, one turn and one size.
  ['"rotate(30) translate(50,0)"', { x: 43.301, y: 25, rotate: 30 }],
  ['"scale(2) translate(10,0)"', { x: 20, scale: 2 }],
  ['"translate(5,5) translate(5,5)"', { x: 10, y: 10 }],
  ['"rotate(90 10 0) rotate(90)"', { x: 10, y: -10, rotate: 180 }],
  ['"rotate(-180)"', { rotate: 180 }],
  // The same size across and down, the other way up, is half a turn.
  ['"scale(-1)"', { rotate: 180 }],
])('a group takes transform=%s as SVG writes it', (transform, group) => {
  expect(draw(`<g transform=${transform} />`)).toEqual([{ tag: 'g', depth: 1, ...group }]);
});
test('its own props come before its transform', () => {
  expect(draw('<g x={10} rotate={90} transform="scale(2)" />')).toEqual([
    { tag: 'g', depth: 1, x: 10, rotate: 90, scale: 2 },
  ]);
  expect(draw('<g x={10} transform="translate(5,5)" />')).toEqual([
    { tag: 'g', depth: 1, x: 15, y: 5 },
  ]);
  expect(draw('<g rotate={-270} cx={5} cy={6} />')).toEqual([
    { tag: 'g', depth: 1, rotate: 90, cx: 5, cy: 6 },
  ]);
});
test.each([
  ['transform="scale(2,3)"', 'g transform scale takes one number, the same across and down'],
  ['transform="scale(1,-1)"', 'g transform scale takes one number, the same across and down'],
  ['transform="skewX(10)"', 'g transform takes translate(x, y), rotate(degrees) and scale(n), not skewX(10)'],
  ['transform="matrix(1 0 0 1 5 5)"', 'g transform takes translate(x, y), rotate(degrees) and scale(n), not matrix(1 0 0 1 5 5)'],
  ['transform="rotate(10 5)"', 'g transform takes translate(x, y), rotate(degrees) and scale(n), not rotate(10 5)'],
  ['transform="translate(a,b)"', 'g transform has translate(a,b), which needs numbers'],
  ['transform={`rotate(${n / 0})`}', 'g transform has rotate(Infinity), which needs numbers'],
  ['transform="scale(0)"', 'g scale must be above 0 and at most 100'],
  ['scale={0}', 'g scale must be above 0 and at most 100'],
  ['scale={101}', 'g scale must be above 0 and at most 100'],
  ['rotate={n / 0}', 'g rotate must be a number'],
  ['x="left"', 'g x must be a number'],
])('a group with %s is refused, and says why', (props, cause) => {
  expect(() => draw(`<g ${props} />`)).toThrow(said(cause));
});
test('groups go as deep as a view does, and no deeper', () => {
  const deep = (groups: number) =>
    draw('<g>'.repeat(groups) + '<circle cx={1} cy={1} r={1} fill="ink" />' + '</g>'.repeat(groups));
  expect(deep(7).at(-1)).toMatchObject({ tag: 'circle', depth: 8 });
  expect(() => deep(8)).toThrow(said('View too large: elements go at most 8 deep'));
});
test('a group is for a drawing, and holds nothing else', () => {
  expect(() => view('<g><text>a</text></g>')).toThrow();
  expect(() => draw('<g><button onPress={() => setN(1)}>a</button></g>')).toThrow();
  expect(() => draw('<g label="a" />')).toThrow(/Invalid g prop label/);
  expect(() => draw('<g fill="ink" />')).toThrow(/Invalid g prop fill/);
  expect(() => draw('<circle cx={1} cy={1} r={1} fill="ink" transform="scale(2)" />')).toThrow(
    /Invalid circle prop transform/
  );
  expect(() => valid({ tag: 'g', depth: 1 }, { tag: 'g', depth: 2, scale: 2 })).not.toThrow();
  expect(() => valid({ tag: 'g', depth: 1 }, { tag: 'stack', depth: 2 })).toThrow();
  expect(() =>
    validateFrame({ revision: 1, nodes: [{ type: 'view', items: [{ tag: 'g', depth: 0 }] }] })
  ).toThrow();
  for (const change of [{ scale: 0 }, { scale: 101 }, { rotate: 361 }, { opacity: 2 }, { fill: 'ink' }, { d: 'M0 0' }])
    expect(() => valid({ tag: 'g', depth: 1, ...change })).toThrow();
});
test('a shape to drag or point at cannot be in a group, and one to press can', () => {
  const circle = (props: string) => `<circle cx={5} cy={5} r={4} fill="ink" label="Dot" ${props} />`;
  expect(() => draw(`<g>${circle('onDrag={(x) => setN(x)}')}</g>`)).toThrow(
    said('circle with onDrag cannot be inside a g: draw it outside the group')
  );
  expect(() => draw(`<g><g>${circle('onPointer={() => setN(1)}')}</g></g>`)).toThrow(
    said('circle with onPointer cannot be inside a g: draw it outside the group')
  );
  expect(
    draw(`<g>${circle('onPress={() => setN(1)}')}</g>${circle('onDrag={(x) => setN(x)}')}`)
  ).toMatchObject([{ tag: 'g' }, { tag: 'circle', depth: 2, press: true }, { tag: 'circle', depth: 1, drag: true }]);
  const dot = { tag: 'circle', cx: 5, cy: 5, r: 4, fill: 'ink', label: 'Dot' };
  expect(() => valid({ tag: 'g', depth: 1 }, { ...dot, depth: 2, press: true })).not.toThrow();
  expect(() => valid({ tag: 'g', depth: 1 }, { ...dot, depth: 1, drag: true })).not.toThrow();
  for (const held of [{ drag: true }, { pointer: true }]) {
    expect(() => valid({ tag: 'g', depth: 1 }, { ...dot, depth: 2, ...held })).toThrow();
    expect(() =>
      valid({ tag: 'g', depth: 1 }, { tag: 'g', depth: 2 }, { ...dot, depth: 3, ...held })
    ).toThrow();
  }
});

test.each([
  ['M10,10L50,10', 'M10 10L50 10'],
  ['  M 10 10 L 50 10  ', 'M10 10L50 10'],
  // More pairs after a move are lines, and more of any step are that step again.
  ['M 10 10 50 10 50 50', 'M10 10L50 10L50 50'],
  ['m 10 10 5 5 5 -5', 'm10 10l5 5l5 -5'],
  ['M0 0 L 10 10 20 20', 'M0 0L10 10L20 20'],
  ['M0 0 h 5 5 v 5 -5', 'M0 0h5h5v5v-5'],
  // Numbers that need nothing between them.
  ['M.5-.5l1e-3 2', 'M0.5 -0.5l0.001 2'],
  ['M 1E2,-3e0 L+5 .5.5.5', 'M100 -3L5 0.5L0.5 0.5'],
  ['M0 0a5 5 0 0110 10', 'M0 0a5 5 0 0 1 10 10'],
  ['M0 0A5 5 0 1,0 10,10z', 'M0 0A5 5 0 1 0 10 10z'],
  ['M0 0A5,5,30,1 1-10,10', 'M0 0A5 5 30 1 1 -10 10'],
  ['M0 0H10V10h-5v-5Z', 'M0 0H10V10h-5v-5Z'],
  ['M0 0C0 10 10 10 10 0S20-10 20 0Q25 5 30 0T40 0', 'M0 0C0 10 10 10 10 0S20 -10 20 0Q25 5 30 0T40 0'],
  ['M0 0 c 0 10 10 10 10 0 s 10 -10 10 0 q 5 5 10 0 t 10 0 z m 5 5 l 1 1', 'M0 0c0 10 10 10 10 0s10 -10 10 0q5 5 10 0t10 0zm5 5l1 1'],
  ['M 4096 -4096 L 0 0', 'M4096 -4096L0 0'],
])('a path d=%j is checked and written in one form', (d, written) => {
  const [path] = draw(`<path d="${d}" />`);
  expect(path).toEqual({ tag: 'path', depth: 1, d: written });
  // The host reads what the guest wrote, and reads the same from what was asked.
  expect(readPath(written)).toEqual(readPath(d));
  expect(() => valid(path)).not.toThrow();
});
test('a path can be worked out, and its numbers must come out as numbers', () => {
  expect(draw('<path d={`M ${n} ${n / 3} L ${n + 30} ${n}`} />')).toMatchObject([{ d: 'M30 10L60 30' }]);
  // A thousandth is as fine as a drawing gets.
  expect(draw('<path d={`M ${n / 7} 0 L ${1.9996} ${-0.0004}`} />')).toMatchObject([{ d: 'M4.286 0L2 0' }]);
  expect(draw('<path d={"M" + [n, n].join(" ") + "h" + n / 4} />')).toMatchObject([{ d: 'M30 30h7.5' }]);
  expect(
    draw('<path d={[[0, 0], [n, 0], [n, n]].map((p, i) => (i ? "L" : "M") + p.join(",")).join(" ")} />')
  ).toMatchObject([{ d: 'M0 0L30 0L30 30' }]);
  for (const [sum, wrong] of [
    ['n / 0', 'Infinity'],
    ['-n / 0', 'Infinity'],
    ['0 / 0', 'NaN'],
    ['Math.sqrt(-n)', 'NaN'],
    ['list[5]', 'undefined'],
    ['null', 'null'],
  ])
    expect(() => draw('<path d={`M ${' + sum + '} 10 L 50 10`} />')).toThrow(
      said(`path d has ${wrong} where a number belongs`)
    );
});
test.each([
  ['', 'path needs d, such as "M 10 10 L 50 10"'],
  ['   ', 'path needs d, such as "M 10 10 L 50 10"'],
  ['L 0 0', 'path d must begin with M'],
  ['10 10 L 0 0', 'path d must begin with M'],
  ['Z', 'path d must begin with M'],
  ['M 0 0 L 1', 'path d: L takes 2 numbers at a time'],
  ['M 0 0 L 1 2 3', 'path d: L takes 2 numbers at a time'],
  ['M 0', 'path d: M takes 2 numbers at a time'],
  ['M 0 0 5', 'path d: L takes 2 numbers at a time'],
  ['M 0 0 C 1 2 3 4 5 L 1 1', 'path d: C takes 6 numbers at a time'],
  ['M 0 0 q 1 2 3', 'path d: q takes 4 numbers at a time'],
  ['M 0 0 H', 'path d: H takes 1 numbers at a time'],
  ['M', 'path d: M takes 2 numbers at a time'],
  ['M 0 0 L C 1 2 3 4 5 6', 'path d: L takes 2 numbers at a time'],
  ['M 0 0 L 1 1 l', 'path d: l takes 2 numbers at a time'],
  ['M 0 0 A 5 5 0 0 1 10', 'path d: A takes 7 numbers at a time'],
  ['M 0 0 A 5 5 0 2 1 10 10', 'path d: the two flags of an arc are 0 or 1'],
  ['M 0 0 A 5 5 0 1 -1 10 10', 'path d: the two flags of an arc are 0 or 1'],
  ['M 0 0 Z 5 5', 'path d has a number after Z'],
  ['M 0 0 B 1 1', 'path d has B, which is no path command'],
  ['M 0 0 L 1 1 url(x)', 'path d has u, which is no path command'],
  ['M 0 0 L 1 #', 'path d has #, which is no number'],
  ['M 0 0 L 1 1;', 'path d has ;, which is no number'],
  ['M 5000 0 L 1 1', 'path d has 5000, and numbers end at 4096 either way'],
  ['M 0 0 L -4096.5 0', 'path d has -4096.5, and numbers end at 4096 either way'],
  ['M 0 0 L 1e9 0', 'path d has 1e9, and numbers end at 4096 either way'],
  ['M0 0' + 'l1 1'.repeat(1000), 'path d has 1001 steps, and one path takes at most 1000: draw it as several paths'],
])('a path d=%j is refused, and says why', (d, cause) => {
  expect(() => draw(`<path d="${d}" />`)).toThrow(said(cause));
  expect(readPath(d)).toBeUndefined();
});
test('a path needs its d as text, and as many steps as fit are fine', () => {
  for (const d of ['', 'd={5}', 'd={["M0 0"]}', 'd={n > 50 && "M0 0"}'])
    expect(() => draw(`<path ${d} />`)).toThrow(said('path needs d, such as "M 10 10 L 50 10"'));
  const most = 'M0 0' + 'l1 1'.repeat(999);
  expect(draw(`<path d="${most}" />`)).toMatchObject([{ d: most }]);
  expect(readPath(most)).toHaveLength(1000);
  // Short as it was written, and too long once its numbers stand apart.
  const close = 'M0 0' + 'c.123-.123.123-.123.123-.123'.repeat(330);
  expect(close.length).toBeLessThan(12000);
  expect(() => draw(`<path d="${close}" />`)).toThrow(said('path d has 12874 characters, and one path takes at most 12000: draw it as several paths'));
});
test('the host checks a path again, in whatever form it comes', () => {
  const path = { tag: 'path', depth: 1 };
  for (const d of ['M0 0L5 5', 'M10,10L50,10', 'm.5-.5 1e-3 2', 'M0 0a5 5 0 0110 10z'])
    expect(() => valid({ ...path, d })).not.toThrow();
  for (const d of [
    undefined,
    '',
    'L0 0',
    'M0 0L1',
    'M0 0B1 1',
    'M0 0A5 5 0 2 1 9 9',
    'M5000 0',
    'M0 0L1 NaN',
    'M0 0' + 'l1 1'.repeat(1000),
    'M0 0' + ' '.repeat(12000) + 'L1 1',
  ])
    expect(() => valid({ ...path, d })).toThrow();
  expect(() => valid({ tag: 'line', depth: 1, x1: 0, y1: 0, x2: 1, y2: 1, stroke: 'ink', d: 'M0 0' })).toThrow();
  expect(() =>
    validateFrame({ revision: 1, nodes: [{ type: 'view', items: [{ tag: 'stack', depth: 0 }, { ...path, depth: 1, d: 'M0 0' }] }] })
  ).toThrow();
});
test('what the host reads from a path is every step from where the drawing begins', () => {
  expect(readPath('M10 10h5v5l-5 0zm1 1 2 2')).toEqual([
    ['M', 10, 10],
    ['L', 15, 10],
    ['L', 15, 15],
    ['L', 10, 15],
    ['Z'],
    ['M', 11, 11],
    ['L', 13, 13],
  ]);
  // A smooth bend mirrors the bend before it, and has none to mirror after a line.
  expect(readPath('M0 0C0 10 10 10 10 0S20 -10 20 0s5 5 10 0')).toEqual([
    ['M', 0, 0],
    ['C', 0, 10, 10, 10, 10, 0],
    ['C', 10, -10, 20, -10, 20, 0],
    ['C', 20, 10, 25, 5, 30, 0],
  ]);
  expect(readPath('M0 0Q5 5 10 0T20 0t10 0L40 0T50 0')).toEqual([
    ['M', 0, 0],
    ['Q', 5, 5, 10, 0],
    ['Q', 15, -5, 20, 0],
    ['Q', 25, 5, 30, 0],
    ['L', 40, 0],
    ['Q', 40, 0, 50, 0],
  ]);
  expect(readPath('M10 10a5 6 30 1 0 10 10')).toEqual([
    ['M', 10, 10],
    ['A', 5, 6, 30, 1, 0, 20, 20],
  ]);
  expect(writePath(readPath('M10,10l40.12345,0a20 20 0 0 1 0 40z') ?? [])).toBe(
    'M10 10L50.123 10A20 20 0 0 1 50.123 50Z'
  );
});
test('a path is filled with ink unless it is given a line and no fill', () => {
  const path = (props: string) => draw(`<path d="M0 0L5 5" ${props} />`)[0];
  expect(path('')).toEqual({ tag: 'path', depth: 1, d: 'M0 0L5 5' });
  expect(path('fill="none" stroke="ink"')).toEqual({ tag: 'path', depth: 1, d: 'M0 0L5 5', stroke: 'ink' });
  expect(path('fill="transparent" stroke="#f00" strokeWidth={2}')).toMatchObject({ stroke: '#ff0000', strokeWidth: 2 });
  expect(path('fill="signal" stroke="none"')).toEqual({ tag: 'path', depth: 1, d: 'M0 0L5 5', fill: 'signal' });
  expect(path('fill="tint" stroke="ink"')).toMatchObject({ fill: 'tint', stroke: 'ink' });
  // With nothing inside it is a line, in ink as a line is.
  expect(path('fill="none" strokeLinejoin="round"')).toEqual({ tag: 'path', depth: 1, d: 'M0 0L5 5', stroke: 'ink' });
  expect(() => path('label="A"')).toThrow(/Invalid path prop label/);
  expect(() => path('points={[[0, 0]]}')).toThrow(/Invalid path prop points/);
});
test('a polygon may have just a stroke, with three or more points and checked paint', () => {
  const polygon = (props: string) => draw(`<polygon points={[[0, 0], [5, 0], [5, 5]]} ${props} />`)[0];
  const outline = { tag: 'polygon', depth: 1, points: [[0, 0], [5, 0], [5, 5]], stroke: '#ff0000' };
  for (const fill of ['', 'fill="none"', 'fill="transparent"'])
    expect(polygon(`${fill} stroke="#f00"`)).toEqual(outline);
  expect(polygon('fill="tint" stroke="#f00"')).toEqual({ ...outline, fill: 'tint' });
  expect(polygon('fill="ink" stroke="none"')).toMatchObject({ fill: 'ink' });
  for (const props of ['', 'fill="none"', 'fill="transparent" stroke="none"', 'fill="none" stroke="purple"', 'fill="purple" stroke="ink"'])
    expect(() => polygon(props)).toThrow();
  expect(() => valid(outline)).not.toThrow();
  for (const bad of [{ stroke: undefined }, { stroke: 'none' }, { fill: 'transparent' }, { points: [[0, 0], [5, 5]] }])
    expect(() => valid({ ...outline, ...bad })).toThrow();
});
test.each([
  'rect x={1} y={1} width={5} height={5}',
  'circle cx={5} cy={5} r={4}',
  'ellipse cx={5} cy={5} rx={4} ry={2}',
])('an explicit empty fill on %s requires a visible stroke', (shape) => {
  const [implicit] = draw(`<${shape} stroke="#f00" />`);
  expect(implicit).not.toHaveProperty('outline');
  const outline = { ...implicit, outline: true };
  for (const fill of ['none', 'transparent'])
    expect(draw(`<${shape} fill="${fill}" stroke="#f00" />`)).toEqual([outline]);
  for (const props of ['', 'stroke="none"', 'stroke="purple"', 'stroke="ink" strokeWidth={0}'])
    expect(() => draw(`<${shape} fill="none" ${props} />`)).toThrow();
  expect(() => valid(outline)).not.toThrow();
  for (const bad of [
    { stroke: undefined },
    { stroke: 'none' },
    { strokeWidth: 0 },
    { fill: 'ink' },
    { tone: 'bad' },
    { outline: false },
  ])
    expect(() => valid({ ...outline, ...bad })).toThrow();
});
test('an outline flag is invalid on a line', () => {
  const [shape] = draw(`<line ${line} />`);
  expect(() => valid({ ...shape, outline: true })).toThrow();
});
test('a shape is drawn without a color that is not there, and one that is not known is named', () => {
  const [plain] = draw('<circle cx={5} cy={5} r={3} fill="muted" stroke="none" />');
  expect(plain).toEqual({ tag: 'circle', depth: 1, cx: 5, cy: 5, r: 3, fill: 'muted' });
  const late = draw('<rect x={0} y={0} width={5} height={5} fill={n > 99 && "bad"} stroke={null} />')[0];
  expect(late).toEqual({ tag: 'rect', depth: 1, x: 0, y: 0, width: 5, height: 5 });
  for (const none of ['"none"', '"transparent"', '{false}', '""'])
    expect(view(`<box fill=${none}><text>a</text></box>`)[0]).toEqual({ tag: 'box', depth: 0 });
  // {list.length && "bad"} is 0 where there is none.
  expect(draw('<circle cx={5} cy={5} r={3} fill={n - 30 && "bad"} stroke={n - 30 && "ink"} />')[0]).toEqual({
    tag: 'circle', depth: 1, cx: 5, cy: 5, r: 3,
  });
  // An open line has no inside, and in SVG it needs to say so.
  expect(draw('<polyline points={[[0, 0], [5, 5]]} fill="none" stroke="ink" />')[0]).toEqual({
    tag: 'polyline', depth: 1, points: [[0, 0], [5, 5]], stroke: 'ink',
  });
  expect(draw(`<${line.replace('x1', 'line x1')} fill="none" />`)[0]).not.toHaveProperty('fill');
  // What it would lose is a region of the picture.
  expect(() => draw('<polyline points={[[0, 0], [5, 5], [9, 0]]} fill="tint" stroke="ink" />')).toThrow(/polyline has nothing inside to fill: draw the region as a polygon/);
  // The refusal is what the model corrects its answer from.
  for (const [body, tag] of [
    ['<circle cx={5} cy={5} r={3} fill="purple" />', 'circle fill: "purple"'],
    ['<line x1={0} y1={0} x2={5} y2={5} stroke="#12" />', 'line stroke: "#12"'],
    ['<circle cx={5} cy={5} r={3} fill="none" />', 'circle fill: "none"'],
    ['<polygon points={[[0, 0], [5, 0], [5, 5]]} fill={false} />', 'polygon fill: that'],
  ])
    expect(() => draw(body)).toThrow(new RegExp(`${tag} is not a color here.* such as "#7c3aed"`));
});
test.each([
  ['line', 'x1={0} y1={0} x2={50} y2={50}'],
  ['polyline', 'points={[[0, 0], [50, 0]]}'],
  ['arc', 'cx={50} cy={50} r={40} from={0} to={90}'],
  ['path', 'd="M 0 0 L 50 0" fill="none"'],
])('a %s whose line has no color is not seen', (tag, props) => {
  const drawn = (stroke: string) => draw(`<${tag} ${props} ${stroke} />`)[0];
  for (const stroke of ['"none"', '"transparent"', '{n > 99 ? "signal" : "none"}'])
    expect(drawn(`stroke=${stroke} opacity={0.5} arrow`)).toMatchObject({ tag, opacity: 0 });
  expect(drawn('stroke={n > 9 ? "signal" : "none"}')).not.toHaveProperty('opacity');
});

test.each([
  ['0', '90', 0, 90],
  // To less than from runs the other way round.
  ['350', '20', 350, 20],
  ['90', '-90', 90, -90],
  ['-90', '90', 270, 450],
  ['3600', '3630', 0, 30],
  // More than one turn is one turn.
  ['0', '800', 0, 360],
  ['90', '-800', 90, -270],
  ['45', '45', 45, 45],
])('an arc from %s to %s is one turn or less, either way round', (from, to, low, high) => {
  const [arc] = draw(`<arc cx={50} cy={50} r={40} from={${from}} to={${to}} />`);
  expect(arc).toEqual({ tag: 'arc', depth: 1, cx: 50, cy: 50, r: 40, from: low, to: high });
  expect(() => valid(arc)).not.toThrow();
});
test('an arc is a line of ink with no fill, and needs its numbers', () => {
  const arc = (props: string) => draw(`<arc cx={50} cy={50} r={40} ${props} />`)[0];
  expect(arc('from={0} to={90} fill="none" stroke="signal" strokeWidth={3}')).toEqual({
    tag: 'arc',
    depth: 1,
    cx: 50,
    cy: 50,
    r: 40,
    from: 0,
    to: 90,
    stroke: 'signal',
    strokeWidth: 3,
  });
  expect(arc('from={0} to={90} fill="signal"')).not.toHaveProperty('fill');
  expect(() => arc('from={0}')).toThrow(said('arc needs a number for to'));
  expect(() => arc('to={9}')).toThrow(said('arc needs a number for from'));
  expect(() => arc('from={0} to={n / 0}')).toThrow(said('arc needs a number for to'));
  expect(() => draw('<arc cx={50} cy={50} r={0 / 0} from={0} to={9} />')).toThrow(
    said('arc needs a number for r')
  );
  expect(() => draw('<arc cy={50} r={5} from={0} to={9} />')).toThrow(said('arc needs a number for cx'));
  expect(() => arc('from={0} to={9} inner={5}')).toThrow(/Invalid arc prop inner/);
  expect(() => arc('from={0} to={9} label="A" onPress={() => setN(1)}')).toThrow(/Invalid arc prop/);
  const made = { tag: 'arc', depth: 1, cx: 9, cy: 9, r: 9, from: 0, to: 90 };
  for (const change of [{ to: 361 }, { from: 10, to: -351 }, { from: -1 }, { from: 361 }, { r: undefined }, { to: undefined }, { fill: 'ink' }, { inner: 2 }])
    expect(() => valid({ ...made, ...change })).toThrow();
  expect(() => valid({ ...made, from: 359, to: -1 })).not.toThrow();
  expect(() =>
    validateFrame({ revision: 1, nodes: [{ type: 'view', items: [{ tag: 'stack', depth: 0 }, made] }] })
  ).toThrow();
  // A sector still goes one way only.
  expect(() => valid({ tag: 'sector', depth: 1, cx: 9, cy: 9, r: 9, from: 90, to: 0, fill: 'ink' })).toThrow();
});

test.each(ends)('a %s has an arrowhead at its end, its start or both', (tag, props) => {
  const arrow = (more: string) => draw(`<${tag} ${props} ${more} />`)[0].arrow;
  expect(arrow('')).toBeUndefined();
  expect(arrow('arrow')).toBe('end');
  expect(arrow('arrow="end"')).toBe('end');
  expect(arrow('arrow="start"')).toBe('start');
  expect(arrow('arrow="both"')).toBe('both');
  expect(arrow('arrow={n > 5}')).toBe('end');
  expect(arrow('arrow={n > 50}')).toBeUndefined();
  expect(arrow('arrow="none"')).toBeUndefined();
  // Any other word still asks for an arrow, and gets the usual one.
  expect(arrow('arrow="sideways"')).toBe('end');
  expect(arrow('markerEnd="url(#arrow)"')).toBe('end');
  expect(arrow('markerStart="url(#arrow)"')).toBe('start');
  expect(arrow('markerStart="url(#tail)" markerEnd="url(#arrow)"')).toBe('both');
  expect(arrow('markerEnd="none"')).toBeUndefined();
  expect(arrow('markerEnd={n > 50 && "url(#arrow)"}')).toBeUndefined();
  // Its own prop is the one that counts.
  expect(arrow('arrow="start" markerEnd="url(#arrow)"')).toBe('start');
  for (const way of ['start', 'end', 'both'])
    expect(() => valid(draw(`<${tag} ${props} arrow="${way}" />`)[0])).not.toThrow();
});
test.each(ends)('a %s has round ends for cap="round", and no other kind', (tag, props) => {
  const cap = (more: string) => draw(`<${tag} ${props} ${more} />`)[0].cap;
  expect(cap('')).toBeUndefined();
  expect(cap('cap="round"')).toBe('round');
  expect(cap('strokeLinecap="round"')).toBe('round');
  expect(cap('cap="square"')).toBeUndefined();
  expect(cap('strokeLinecap="butt"')).toBeUndefined();
  expect(cap('cap="butt" strokeLinecap="round"')).toBeUndefined();
  expect(cap('strokeLinejoin="round"')).toBeUndefined();
});
test.each(filled)('a %s has no ends for an arrowhead or a cap', (tag, props) => {
  expect(() => draw(`<${tag} ${props} arrow />`)).toThrow(new RegExp(`Invalid ${tag} prop arrow`));
  expect(() => draw(`<${tag} ${props} cap="round" />`)).toThrow(new RegExp(`Invalid ${tag} prop cap`));
  const [shape] = draw(`<${tag} ${props} markerEnd="url(#a)" markerStart="url(#a)" strokeLinecap="round" />`);
  expect(shape).not.toHaveProperty('arrow');
  expect(shape).not.toHaveProperty('cap');
  expect(() => valid({ ...shape, arrow: 'end' })).toThrow();
  expect(() => valid({ ...shape, cap: 'round' })).toThrow();
});
test.each([...ends, ...filled])('a %s can be dashed and seen through', (tag, props) => {
  const one = (more: string) => draw(`<${tag} ${props} ${more} />`)[0];
  expect(one('')).not.toHaveProperty('dash');
  expect(one('')).not.toHaveProperty('opacity');
  expect(one('dash')).toMatchObject({ dash: 6 });
  expect(one('dash={3}')).toMatchObject({ dash: 3 });
  expect(one('dash="4px"')).toMatchObject({ dash: 4 });
  expect(one('dash={n > 5}')).toMatchObject({ dash: 6 });
  // The first number of a list of dashes is how long a dash is.
  expect(one('strokeDasharray="5,4"')).toMatchObject({ dash: 5 });
  expect(one('strokeDasharray="2.5 1"')).toMatchObject({ dash: 2.5 });
  expect(one('strokeDasharray={[8, 2]}')).toMatchObject({ dash: 8 });
  expect(one('strokeDasharray={4}')).toMatchObject({ dash: 4 });
  expect(one('strokeDasharray="dashed"')).toMatchObject({ dash: 6 });
  expect(one('dash={2} strokeDasharray="9"')).toMatchObject({ dash: 2 });
  expect(one('dash={99999}')).toMatchObject({ dash: 4096 });
  for (const none of ['dash={false}', 'dash={0}', 'dash={-3}', 'dash={n / 0 < 0}', 'strokeDasharray="none"', 'strokeDasharray=""', 'strokeDasharray={0}'])
    expect(one(none)).not.toHaveProperty('dash');
  expect(one('opacity={0.4}')).toMatchObject({ opacity: 0.4 });
  expect(one('opacity="0.5"')).toMatchObject({ opacity: 0.5 });
  expect(one('fillOpacity={0.3}')).toMatchObject({ opacity: 0.3 });
  expect(one('strokeOpacity={0.6}')).toMatchObject({ opacity: 0.6 });
  // The least of them, between nothing and all.
  expect(one('opacity={0.8} fillOpacity={0.2} strokeOpacity={0.5}')).toMatchObject({ opacity: 0.2 });
  expect(one('opacity={-2}')).toMatchObject({ opacity: 0 });
  for (const all of ['opacity={1}', 'opacity={7}', 'opacity="faint"', 'opacity={n / 0}', 'fillOpacity={1} strokeOpacity={2}'])
    expect(one(all)).not.toHaveProperty('opacity');
  expect(() => valid(one('dash={3} opacity={0.4}'))).not.toThrow();
  for (const change of [{ dash: 0 }, { dash: -1 }, { dash: 5000 }, { opacity: -0.1 }, { opacity: 1.5 }])
    expect(() => valid({ ...one(''), ...change })).toThrow();
});
test('a group and words in a drawing can be seen through, and neither is dashed', () => {
  expect(draw('<g opacity={3} />')).toEqual([{ tag: 'g', depth: 1 }]);
  expect(draw('<g fillOpacity={0.5} strokeOpacity={0.25} />')).toEqual([{ tag: 'g', depth: 1, opacity: 0.25 }]);
  expect(draw('<text x={1} y={1} opacity={0.5}>a</text>')).toMatchObject([{ opacity: 0.5 }]);
  expect(draw('<text x={1} y={1} fillOpacity={0.5}>a</text>')).toMatchObject([{ opacity: 0.5 }]);
  expect(() => draw('<g dash />')).toThrow(/Invalid g prop dash/);
  expect(() => draw('<text x={1} y={1} dash>a</text>')).toThrow(/Invalid text prop dash/);
  expect(draw('<text x={1} y={1} strokeDasharray="4">a</text>')[0]).not.toHaveProperty('dash');
});

test('words in a drawing begin, end or have their middle at their place', () => {
  const words = (props: string) => draw(`<text x={5} y={9} ${props}>a</text>`)[0];
  expect(words('')).toEqual({ tag: 'text', depth: 1, text: 'a', x: 5, y: 9 });
  expect(words('anchor="start"')).toMatchObject({ anchor: 'start' });
  expect(words('anchor="end"')).toMatchObject({ anchor: 'end' });
  expect(words('textAnchor="end"')).toMatchObject({ anchor: 'end' });
  expect(words('anchor="start" textAnchor="end"')).toMatchObject({ anchor: 'start' });
  // The middle is where they are without being told, and for any other word.
  for (const middle of ['anchor="middle"', 'textAnchor="middle"', 'anchor="left"', 'anchor={5}', 'anchor="middle" textAnchor="end"'])
    expect(words(middle)).not.toHaveProperty('anchor');
  for (const dropped of ['dominantBaseline="middle"', 'alignmentBaseline="central"', 'dominantBaseline={globalThis}'])
    expect(words(dropped)).toEqual({ tag: 'text', depth: 1, text: 'a', x: 5, y: 9 });
});
test('they turn about their place, and are bold, small or large', () => {
  const words = (props: string) => draw(`<text x={5} y={9} ${props}>a</text>`)[0];
  expect(words('rotate={-90}')).toMatchObject({ rotate: -90 });
  expect(words('rotate={270}')).toMatchObject({ rotate: -90 });
  expect(words('rotate={n * 30}')).toMatchObject({ rotate: 180 });
  expect(words('rotate={360}')).not.toHaveProperty('rotate');
  expect(words('rotate={0}')).not.toHaveProperty('rotate');
  expect(() => words('rotate={n / 0}')).toThrow(said('text rotate must be a number of degrees'));
  expect(() => words('rotate="90deg"')).toThrow(said('text rotate must be a number of degrees'));
  expect(words('weight="bold"')).toMatchObject({ weight: 'bold' });
  for (const bold of ['fontWeight="bold"', 'fontWeight="bolder"', 'fontWeight={600}', 'fontWeight="700"', 'fontWeight={900}'])
    expect(words(bold)).toMatchObject({ weight: 'bold' });
  for (const usual of ['weight="heavy"', 'weight={true}', 'fontWeight="normal"', 'fontWeight={500}', 'fontWeight="lighter"', 'weight="normal" fontWeight="bold"'])
    expect(words(usual)).not.toHaveProperty('weight');
  expect(words('size="small"')).toMatchObject({ size: 'small' });
  expect(words('size="large"')).toMatchObject({ size: 'large' });
  expect(words('fontSize={11}')).toMatchObject({ size: 'small' });
  expect(words('fontSize="9px"')).toMatchObject({ size: 'small' });
  expect(words('fontSize={16}')).toMatchObject({ size: 'large' });
  expect(words('fontSize="24"')).toMatchObject({ size: 'large' });
  expect(words('size="small" fontSize={30}')).toMatchObject({ size: 'small' });
  for (const usual of ['fontSize={12}', 'fontSize={15.5}', 'fontSize="big"', 'fontSize={n / 0 - n / 0}'])
    expect(words(usual)).not.toHaveProperty('size');
  const all = words('anchor="end" rotate={45} weight="bold" size="large" opacity={0.5} fill="signal"');
  expect(all).toEqual({ tag: 'text', depth: 1, text: 'a', x: 5, y: 9, anchor: 'end', rotate: 45, weight: 'bold', size: 'large', opacity: 0.5, fill: 'signal' });
  expect(() => valid(all)).not.toThrow();
  for (const change of [{ anchor: 'left' }, { weight: 'heavy' }, { rotate: 400 }, { opacity: 2 }, { arrow: 'end' }, { dash: 4 }, { cap: 'round' }, { scale: 2 }])
    expect(() => valid({ ...all, ...change })).toThrow();
});
test('they can be code, which keeps its spaces', () => {
  const words = (props: string) => draw(`<text x={5} y={9} ${props}>{"ls  *.c"}</text>`)[0];
  for (const code of ['code', 'code={true}', 'mono', 'fontFamily="ui-monospace, monospace"', 'fontFamily="Menlo"', 'code fontFamily="serif"'])
    expect(words(code), code).toEqual({ tag: 'text', depth: 1, text: 'ls  *.c', x: 5, y: 9, code: true });
  for (const usual of ['', 'code={false}', 'fontFamily="serif"', 'fontFamily={5}', 'code={false} fontFamily="monospace"'])
    expect(words(usual), usual).not.toHaveProperty('code');
  expect(() => valid(words('code'))).not.toThrow();
  expect(() => valid({ ...words('code'), code: false })).toThrow();
  // The face of any other tag is the host's, and costs no answer.
  expect(view('<metric label="A" value="1" fontFamily="monospace" />')).toEqual([{ tag: 'metric', depth: 0, label: 'A', text: '1' }]);
});
test('words outside a drawing are bold or code, and else set by the page, whatever they ask for', () => {
  expect(
    view('<text anchor="end" textAnchor="end" rotate={n / 0} weight="bold" fontWeight={700} fontSize={20} opacity={0.5} fillOpacity={0.2} dominantBaseline="middle">a</text>')
  ).toEqual([{ tag: 'text', depth: 0, text: 'a', weight: 'bold' }]);
  expect(view('<text code>{"a  b"}</text>')).toEqual([{ tag: 'text', depth: 0, text: 'a  b', code: true }]);
  for (const change of [{ anchor: 'end' }, { rotate: 90 }, { opacity: 0.5 }])
    expect(() =>
      validateFrame({ revision: 1, nodes: [{ type: 'view', items: [{ tag: 'text', depth: 0, text: 'a', ...change }] }] })
    ).toThrow();
});

test('a view box says how large a drawing is', () => {
  const size = (props: string) => view(`<svg ${props} label="In"><circle cx={1} cy={1} r={1} fill="ink" /></svg>`)[0];
  expect(size('viewBox="0 0 30 40"')).toEqual({ tag: 'svg', depth: 0, label: 'In', width: 30, height: 40 });
  expect(size('viewBox="0,0,30,40"')).toMatchObject({ width: 30, height: 40 });
  expect(size('viewBox={`0 0 ${n} ${n * 2}`}')).toMatchObject({ width: 30, height: 60 });
  // The numbers of the drawing are in it, so a size on the page beside it cuts nothing off.
  for (const page of ['width={60}', 'width={60} height={80}', 'width={10} height={10}', 'width="100%"'])
    expect(size(`viewBox="0 0 30 40" ${page}`)).toEqual({ tag: 'svg', depth: 0, label: 'In', width: 30, height: 40 });
  expect(size('viewBox="none" width={60} height={80}')).toMatchObject({ width: 60, height: 80 });
  expect(size('width={60} height={80}')).toEqual({ tag: 'svg', depth: 0, label: 'In', width: 60, height: 80 });
  for (const none of ['', 'viewBox="0 0 30"', 'viewBox="none"', 'viewBox={5}', 'viewBox="0 0 -30 40"', 'viewBox="0 0 5000 40"'])
    expect(() => size(none)).toThrow();
  expect(() => view('<stack viewBox="0 0 3 4"><text>a</text></stack>')).toThrow(/Invalid stack prop viewBox/);
  expect(() => size('width={9} height={9} preserveAspectRatio="none"')).toThrow(/Invalid svg prop preserveAspectRatio/);
});
test('a view box that begins elsewhere than 0 0 draws what is in it, where it is in it', () => {
  const inside = (shapes: string, box = '-50 -20 100 100') => view(`<svg viewBox="${box}" width={300} height={300} label="In">${shapes}</svg>`);
  expect(inside('<circle cx={0} cy={0} r={3} fill="ink" />')).toEqual([
    { tag: 'svg', depth: 0, label: 'In', width: 100, height: 100 },
    { tag: 'circle', depth: 1, cx: 50, cy: 20, r: 3, fill: 'ink' },
  ]);
  const shape = (jsx: string) => inside(jsx).slice(1);
  expect(shape('<rect x={-50} y={-20} width={9} height={8} fill="ink" />')).toMatchObject([{ x: 0, y: 0, width: 9, height: 8 }]);
  expect(shape('<text x={1} y={2}>a</text>')).toMatchObject([{ x: 51, y: 22 }]);
  expect(shape('<line x1={-1} y1={-2} x2={3} y2={4} stroke="ink" />')).toMatchObject([{ x1: 49, y1: 18, x2: 53, y2: 24 }]);
  expect(shape('<polygon points={[[0, 0], [5, 5], [0, 5]]} fill="ink" />')).toMatchObject([{ points: [[50, 20], [55, 25], [50, 25]] }]);
  expect(shape('<arc cx={0} cy={0} r={9} from={0} to={90} stroke="ink" />')).toMatchObject([{ cx: 50, cy: 20, r: 9 }]);
  // What a path counts from the drawing moves, and what it counts from the step before stays.
  expect(shape('<path d="M0 0l5 5" stroke="ink" />')).toEqual([{ tag: 'path', depth: 1, d: 'M50 20l5 5', stroke: 'ink' }]);
  expect(shape('<path d="m1 2 3 4H5V6h1v1C1 2 3 4 5 6S1 2 3 4Q1 2 3 4T5 6A7 8 9 0 1 1 2a7 8 9 0 1 1 2zm1 1" stroke="ink" />')).toMatchObject([
    { d: 'm51 22l3 4H55V26h1v1C51 22 53 24 55 26S51 22 53 24Q51 22 53 24T55 26A7 8 9 0 1 51 22a7 8 9 0 1 1 2zm1 1' },
  ]);
  expect(shape('<g x={1}><path d="M0 0L5 5" stroke="ink" /></g>')).toMatchObject([{ tag: 'g', x: 51, y: 20 }, { d: 'M0 0L5 5' }]);
  expect(shape('<g rotate={90} cx={5}><circle cx={5} cy={0} r={3} fill="ink" /></g>')).toMatchObject([{ tag: 'g', x: 50, y: 20, rotate: 90, cx: 5 }, { cx: 5, cy: 0 }]);
  expect(inside('<g x={5} y={5}><circle cx={0} cy={0} r={3} fill="ink" /></g>', '5 5 10 10')[1]).toEqual({ tag: 'g', depth: 1 });
  // So paths between other shapes take no more room than in a box that begins at 0 0.
  const pairs = '{Array.from({ length: 255 }, (_, i) => <><circle cx={i} cy={2} r={3} fill="ink" /><path d={"M" + i + " 0h9v2"} stroke="bad" /></>)}';
  expect(inside(pairs, '-200 -200 400 400')).toHaveLength(511);
  // A number at the edge has no room to move. Such a path stays as it is, in a group that moves it.
  const far = '<path d="M0 0L4090 5" stroke="ink" /><path d="M0 0l6 6" stroke="ink" />';
  expect(shape(far)).toMatchObject([{ tag: 'g', depth: 1, x: 50, y: 20 }, { tag: 'path', depth: 2, d: 'M0 0L4090 5' }, { tag: 'path', depth: 2, d: 'M0 0l6 6' }]);
  // The paths after it are in that group too, so many of them need only one.
  expect(inside(`{Array.from({ length: 255 }, () => <>${far}</>)}`, '-50 -20 100 100')).toHaveLength(512);
  // Four numbers in a list say the same. A box that cannot be read is refused, as its drawing would be cut off.
  const written = (box: string) => view(`<svg viewBox=${box} width={9} height={9} label="In"><circle cx={0} cy={0} r={3} fill="ink" /></svg>`);
  expect(written('{[-50, -20, 100, 100]}')).toMatchObject([{ width: 100, height: 100 }, { cx: 50, cy: 20 }]);
  for (const wrong of ['"-50 -50 100"', '"NaN 0 100 100"', '"-5 -5 0 0"', '{{ x: -50, y: -50, width: 100, height: 100 }}'])
    expect(() => written(wrong), wrong).toThrow(/svg viewBox needs four numbers, such as "0 0 320 200"/);
  for (const none of ['"0 0 30"', '"none"', '""', '{null}']) expect(written(none)).toMatchObject([{ width: 9, height: 9 }, { cx: 0, cy: 0 }]);
  // The next drawing begins at 0 0 again.
  expect(view('<><svg viewBox="-5 -5 10 10" label="a"><circle cx={0} cy={0} r={1} fill="ink" /></svg><svg width={9} height={9} label="b"><circle cx={0} cy={0} r={1} fill="ink" /></svg></>').at(-1)).toMatchObject({ cx: 0, cy: 0 });
});
test('a shape a person drags in such a view box gives places as the drawing has them', () => {
  const guest = engine.open();
  try {
    const [program] = compileAnswerUi(
      ':::jsx\nfunction Answer() {\nconst [at, setAt] = useState([0, 0])\nreturn <svg viewBox="-50 -50 100 100" label="In"><circle cx={at[0]} cy={at[1]} r={3} fill="ink" label="Dot" onDrag={(x, y) => setAt([x, y])} dragX={[-40, 40]} /><text x={0} y={0}>{at.join(" ")}</text></svg>\n}\n:::'
    );
    let frame = guest.install(program);
    const items = () => (frame.nodes[0].type === 'view' ? frame.nodes[0].items : []);
    expect(items()[1]).toMatchObject({ cx: 50, cy: 50, dragX: [10, 90] });
    const reply = guest.inputMessage(frame.revision, 0, viewPointer(1, 'move', 20, 60));
    if (!('indices' in reply)) throw Error('Expected an update');
    frame = mergeUpdate(frame, reply);
    // Its one limit lets it move across alone.
    expect(items()[1]).toMatchObject({ cx: 20, cy: 50 });
    expect(items()[2].text).toBe('-30 0');
  } finally {
    guest.dispose();
  }
});
test('what a drawing cannot hold is still refused by name', () => {
  for (const [shape, said] of [
    ['<use href="#a" />', /Unknown JSX primitive use/],
    ['<defs></defs>', /Unknown JSX primitive defs/],
    ['<marker></marker>', /Unknown JSX primitive marker/],
    ['<path d="M0 0L1 1" style={{ fill: "red" }} />', /Invalid path prop style/],
    ['<path d="M0 0L1 1" href="x" />', /Invalid path prop href/],
    ['<path d="M0 0L1 1" transform="scale(2)" />', /Invalid path prop transform/],
    ['<text x={1} y={1} transform="rotate(-90)">a</text>', /Invalid text prop transform/],
    ['<g style="opacity: 0.5" />', /Invalid g prop style/],
    ['<line x1={0} y1={0} x2={5} y2={5} stroke="ink" d="M0 0" />', /Invalid line prop d/],
  ] as const)
    expect(() => draw(shape)).toThrow(said);
});
