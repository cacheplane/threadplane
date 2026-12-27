import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';
import type { Frame } from './protocol';
import { createRuntime } from './runtime';

// A control goes where there is nothing to draw, and back. It must never stop there.
const engine = await createRuntime();
type Items = { tag: string }[];
const itemsOf = (frame: Frame, node: number) => (frame.nodes[node] as unknown as { items: Items }).items;

/** The item of `drawing` with n at 3, at 0 and at 3 again, as a reader moves the range beside it. */
function moved(drawing: string) {
  const guest = engine.open();
  try {
    const frame = compileAnswerUi(
      `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(3)\nconst some = [1, 2, 3].slice(0, n)\nreturn <stack>
<input type="range" label="N" min={0} max={9} value={n} onChange={setN} />\n${drawing}\n</stack>\n}\n:::`
    )
      .map((program) => guest.install(program))
      .at(-1) as Frame;
    const shown = [itemsOf(frame, 1)];
    for (const n of [0, 3]) {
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
  expect(before).toHaveLength(1);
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
  ['<meter parts={some.map(i => ["P" + i, i])} max={n} />'],
  ['<timeline spans={some.map(i => ["S", 0, i])} />'],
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
