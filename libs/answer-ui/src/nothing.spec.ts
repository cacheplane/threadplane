import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';
import type { Frame } from './protocol';
import { createRuntime } from './runtime';

// A control goes where there is nothing to draw, and back. It must never stop there.
const engine = await createRuntime();
type Items = { tag: string }[];
const itemsOf = (frame: Frame, node: number) => (frame.nodes[node] as unknown as { items: Items }).items;

/** The items of `drawing` with n at 3, at each of `to` and at 3 again, as a reader moves the range beside it. */
function moved(drawing: string, to = [0]) {
  const guest = engine.open();
  try {
    const frame = compileAnswerUi(
      `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(3)\nconst some = [1, 2, 3].slice(0, Math.max(0, n))\nreturn <stack>
<input type="range" label="N" min={-5} max={9} value={n} onChange={setN} />\n${drawing}\n</stack>\n}\n:::`
    )
      .map((program) => guest.install(program))
      .at(-1) as Frame;
    const shown = [itemsOf(frame, 1)];
    for (const n of [...to, 3]) {
      // A move that is refused gives the frame from before it, which looks like an answer.
      expect(guest.inputMessage(frame.revision, 0, viewChange(0, n)), `n at ${n}`).not.toHaveProperty('type', 'rejected');
      shown.push(itemsOf(guest.input(frame.revision, 0, viewChange(0, n)) as Frame, 1));
    }
    return shown;
  } finally {
    guest.dispose();
  }
}

test.each([
  // An empty list is an answer: there is nothing at this setting.
  ['arrows', '<vectors arrows={n ? [["Wind", 240, 12 / n]] : []} resolve={0} sum />'],
  ['spans', '<timeline spans={some.map(i => ["S" + i, 0, i])} />'],
  ['parts of a meter', '<meter parts={some.map(i => ["P" + i, i])} />'],
  ['an amount that is not known', '<meter value={n ? 6 / n : null} max={9} />'],
  ['bars', '<chart kind="bar" label="C" labels={some.map(String)} values={some} />'],
  ['choices', '<select label="S" value={0} options={some.map(String)} onChange={setN} />'],
  ['a drawing as wide as its parts', '<svg width={40 * n} height={40} label="D"><rect x={0} y={0} width={9} height={9} fill="ink" /></svg>'],
  ['steps between the tags', '<steps>{some.map(String)}</steps>'],
  ['arrows that are not there', '<vectors arrows={n > 0 && [["Wind", 240, n]]} />'],
  ['nodes', '<graph nodes={some} edges={[]} />'],
  ['steps', '<steps items={some.map(String)} />'],
  ['steps that wait', '<steps items={[n > 0 && "Go"]} />'],
  ['a player', '<player step={0} count={some.length} onChange={setN} />'],
  ['captions', '<player step={0} captions={some.map(String)} onChange={setN} />'],
  ['formulas', '<formula lines={some.map(i => "x = " + i)} />'],
  ['a formula that is typed', '<formula>{"x".repeat(n)}</formula>'],
  ['messages', '<sequence messages={some.map(i => ["A", "B", "call " + i])} />'],
  ['the points of a line', '<plot x="x" y="y" lines={[["Path", some.map(i => [i, i])]]} />'],
  ['dots', '<plot x="x" y="y" dots={some.map(i => ["D" + i, i, i])} />'],
  ['places', '<map unit="NM" places={some.map(i => ["P" + i, 0, i])} />'],
  // So is an amount that has come to nothing.
  ['a track', '<map unit="NM" tracks={[["Off", [[0, 5], [n, 5]]]]} />'],
  ['a ring', '<map unit="NM" rings={[[n, "Range"]]} />'],
  ['an arc', '<map unit="NM" arcs={[[[0, 0], 5, 90, 90 + n]]} />'],
])('a drawing goes and comes back with its data, and the control goes on: %s', (_, drawing) => {
  const [before, none, after] = moved(drawing);
  expect(before[0].tag).not.toBe('stack');
  // As where a condition draws nothing.
  expect(none).toEqual([{ tag: 'stack', depth: 0 }]);
  expect(after).toEqual(before);
});

test.each([
  ['<map unit="NM" places={[["VOR", 0, 0]]} tracks={[["Off", ["VOR", [90, n]]]]} />', 'tracks'],
  ['<map unit="NM" places={[["VOR", 0, 0]]} tracks={[["Hold", ["hold", "VOR", 90, "right", n]]]} />', 'tracks'],
  ['<map unit="NM" places={[["VOR", 0, 0]]} rings={[["VOR", n]]} />', 'rings'],
  ['<map unit="NM" places={[["VOR", 0, 0]]} arcs={[["VOR", n, 0, 90]]} />', 'arcs'],
  ['<map unit="NM" places={[["VOR", 0, 0]]} sectors={[["VOR", 5, 0, 10 * n]]} />', 'sectors'],
  ['<compass needles={[[90, "Course"]]} sectors={[[90, 90 + n, "Drift"]]} />', 'sectors'],
  ['<plot x="x" y="y" dots={[["Now", 1, 1]]} lines={[["Path", some.map(i => [i, i])]]} />', 'lines'],
  ['<plot x="x" y="y" dots={[["Now", 1, 1]]} areas={[["Work", some.map(i => [i, i * i])]]} />', 'areas'],
])('one thing of several that comes to nothing goes alone: %s', (drawing, prop) => {
  const [before, none, after] = moved(drawing);
  expect(before[0]).toHaveProperty(prop);
  expect(none).toHaveLength(1);
  expect(none[0]).not.toHaveProperty(prop);
  expect(after).toEqual(before);
});

test.each([
  ['<meter max={n} value={n} />'],
  ['<timeline spans={[["S", 0, n]]} />'],
  ['<cells items={some} />'],
  ['<tokens parts={some.map(i => [String(i), "digit"])} />'],
  ['<runway length={3000} spans={[[0, 1000 * n, "Roll"]]} remaining />'],
  ['<vectors arrows={[["Wind", 240, n]]} resolve={0} />'],
  ['<compass winds={[[240, n]]} strips={[[270, "27"]]} parts />'],
  ['<code language="python" lines={some.map(String)} mark={n} />'],
  ['<table columns={["A"]} rows={some.map(i => [i])} />'],
  ['<facts rows={some.map(i => ["A", i])} />'],
])('%s is drawn at nothing too', (drawing) => {
  const [before, , after] = moved(drawing);
  expect(after).toEqual(before);
});

test('a drawing that lacks what it is made of is refused, and says what', () => {
  for (const tag of ['vectors', 'graph', 'steps', 'player', 'formula', 'sequence', 'plot', 'map'])
    expect(() => moved(`<${tag} label="A" ${tag === 'player' ? 'step={0} onChange={setN}' : ''} />`), tag).toThrow();
});

// {n > 0 && [...]}, {some.length && [...]} and {n > 0 ? [...] : null} say that there is none, of all of them or of one.
test.each([
  ['map', 'places', '[["A", 0, 0]]'],
  ['plot', 'x="x" y="y" lines', '[["P", [[0, 0], [1, 1]]]]'],
  ['timeline', 'spans', '[["S", 0, 2]]'],
  ['meter', 'parts', '[["P", 2]]'],
  ['graph', 'nodes', '["A", "B"]'],
  ['sequence', 'messages', '[["A", "B", "Hello"]]'],
  ['steps', 'items', '["Go"]'],
  ['player', 'step={0} onChange={setN} captions', '["One", "Two"]'],
  ['formula', 'lines', '["x = 1"]'],
  ['vectors', 'arrows', '[["Wind", 240, 9]]'],
])('a list that is left out is an empty one: %s', (tag, prop, list) => {
  for (const none of [`n > 0 && ${list}`, `some.length && ${list}`, `n > 0 ? ${list} : null`, `n > 0 ? ${list} : undefined`, `n > 0 ? ${list} : []`]) {
    const [before, gone, after] = moved(`<${tag} ${prop}={${none}} />`);
    expect(before[0].tag).toBe(tag);
    expect(gone, none).toEqual([{ tag: 'stack', depth: 0 }]);
    expect(after).toEqual(before);
  }
});

test.each([
  ['<map places={[["A", 0, 0], n > 0 && ["B", 90, 5]]} />', '<map places={[["A", 0, 0]]} />'],
  ['<map places={[["A", 0, 0]]} tracks={n > 0 && [["T", ["A", [90, 5]]]]} />', '<map places={[["A", 0, 0]]} />'],
  ['<map places={[["A", 0, 0]]} rings={[n > 0 && ["A", 5]]} />', '<map places={[["A", 0, 0]]} />'],
  ['<plot x="x" y="y" dots={[["D", 1, 1]]} rules={n > 0 && [["R", 3]]} />', '<plot x="x" y="y" dots={[["D", 1, 1]]} />'],
  ['<meter value={2} max={9} marks={[n > 0 && [n, "Now"]]} zones={n > 0 && [[4, "good"]]} />', '<meter value={2} max={9} />'],
  ['<graph nodes={["A", "B"]} edges={n > 0 && [[0, 1]]} />', '<graph nodes={["A", "B"]} />'],
  ['<graph nodes={["A", "B"]} edges={[n > 0 && [0, 1]]} />', '<graph nodes={["A", "B"]} />'],
  ['<sequence messages={[["A", "B", "x"], n > 0 && ["B", "A", "y"]]} />', '<sequence messages={[["A", "B", "x"]]} />'],
  ['<runway length={3000} spans={[n > 0 && [0, 900, "Roll"]]} marks={[n > 0 && [900, "Stop"]]} />', '<runway length={3000} />'],
  ['<code lines={["a", n > 0 && "b"]} />', '<code lines={["a"]} />'],
  ['<cells items={n > 0 && [1, 2]} />', '<cells items={[]} />'],
  ['<table columns={["A"]} rows={[["a"], n > 0 && ["b"]]} />', '<table columns={["A"]} rows={[["a"]]} />'],
  ['<table columns={["A"]} rows={n > 0 && [["a"]]} />', '<table columns={["A"]} rows={[]} />'],
  ['<vectors arrows={[["A", 90, 5], n > 0 ? ["B", 180, 2] : undefined]} />', '<vectors arrows={[["A", 90, 5]]} />'],
  ['<facts rows={[["A", 1], n > 0 && ["B", 2]]} />', '<facts rows={[["A", 1]]} />'],
])('one of them that is left out goes alone: %s', (drawing, rest) => {
  const [before, none, after] = moved(drawing);
  expect(none).toEqual(moved(rest)[0]);
  expect(before).not.toEqual(none);
  expect(after).toEqual(before);
});

// Past nothing, and with too few points for a region: a mistake where the answer begins, and a place on the way of a control.
test.each([
  ['<plot x="x" y="y" areas={[["Work", some.map(i => [i, i * i])]]} />', []],
  ['<svg width={90} height={90} label="D"><rect x={0} y={0} width={9 * n} height={9} fill="ink" /></svg>', ['svg']],
  ['<svg width={90} height={90} label="D"><circle cx={9} cy={9} r={n} label="H" fill="ink" onPress={() => setN(1)} /></svg>', ['svg']],
  ['<svg width={90} height={90} label="D"><polygon points={some.map(i => [i, i * i])} fill="ink" /></svg>', ['svg']],
  ['<svg width={90} height={90} label="D"><path d={some.map((x, i) => (i ? "L " : "M ") + x + " 1").join(" ")} stroke="ink" /></svg>', ['svg']],
  ['<runway length={900 * n} />', []],
])('a control goes on past nothing: %s', (drawing, left) => {
  const [before, , , none, after] = moved(drawing, [2, 1, -1]);
  expect(none.map((item) => item.tag)).toEqual(left.length ? left : ['stack']);
  expect(after).toEqual(before);
});

test('what goes on past nothing where it can is drawn there', () => {
  const at = (drawing: string) => moved(drawing, [-2])[1][0] as unknown as Record<string, unknown[][]>;
  // Two west is two past the place that it was east of.
  expect(at('<map places={[["A", 0, 0], ["You", 90, n, "aircraft"]]} />')['places'][1].slice(0, 4)).toEqual(['You', -2, 0, 'aircraft']);
  // What is left of a budget that is spent has no part of the bar.
  expect(at('<meter parts={[["Spent", 5], ["Left", n]]} max={5} />')['parts']).toEqual([['Spent', 5]]);
  // A line goes with the node at its end.
  expect(at('<graph nodes={["A", "B", "C"].slice(0, n > 0 ? 3 : 2)} edges={[[0, 1], [1, 2]]} />')['edges']).toEqual([[0, 1, '']]);
  // A cell and a number without a value are empty.
  expect(at('<table columns={["A", "B"]} rows={[["a", n > 0 ? 6 / n : null]]} />')['rows']).toEqual([['a', '']]);
  expect(at('<metric label="A" value={n > 0 ? 6 / n : null} />')['text']).toBe('');
});

test.each([
  ['<steps items={[{ heading: "First" }, { heading: "Second" }]} />', 'steps: items needs at least one step'],
  ['<formula>{{ a: "x" }.b}</formula>', 'formula: value needs a formula'],
  ['<vectors arrows={[{ a: 1 }.b]} />', 'vectors arrows: there is nothing to draw'],
  ['<plot x="x" y="y" lines={[["P", [{ year: 1, v: 2 }].map(d => [d.year, d.value])]]} />', 'plot lines: there is nothing to draw'],
  ['<plot x="x" y="y" dots={[["You", { a: 1 }.b, 1]]} />', 'plot lines: there is nothing to draw'],
  ['<plot x="x" y="y" lines={[["L", [[0, 5], [9, 5]]]]} areas={[["Under", [[0, 5], [9, 5]]]]} />', 'plot areas: "Under" needs 3 points or more, and has 2'],
  ['<map places={[["A", 0, 0]]} rings={[["A", -5]]} />', 'map rings: a ring is'],
  ['<map places={[["Home", 37, -122]]} />', 'map places: a range cannot be below zero'],
  ['<svg width={90} height={90} label="D"><rect x={0} y={50} width={9} height={-20} fill="ink" /></svg>', 'height'],
])('a mistake where the answer begins is refused, and never only gone: %s', (drawing, why) => {
  expect(() => moved(drawing)).toThrow(why);
});
