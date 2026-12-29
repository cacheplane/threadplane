import { describe, expect, test } from 'vitest';
import type { InputRejection, ViewItem } from './api';
import { compileAnswerUi } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { partTags } from './parts';
import { acceptsViewInput, view } from './primitives';
import { validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';
import { stepCount, stepPlace, viewChange, viewChart, viewHandle, viewMark } from './view/codes';

// The tags that each draw one thing, from the JSX a model writes to the
// frame the page gets and back: the real compiler, a real guest and the
// validator of the host. What each module does alone is in `parts/*.spec.ts`.
const engine = await createRuntime();
const wrap = (state: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' + state + '\nreturn (<stack>\n' + body + '\n</stack>)\n}\n:::';
const itemsOf = (nodes: unknown) => (nodes as { items: ViewItem[] }[])[0].items;
function open(body: string, state = 'const [n,setN]=useState(0)') {
  const guest = engine.open();
  try {
    const first = compileAnswerUi(wrap(state, body)).map((p) => guest.install(p)).at(-1);
    if (!first) throw Error('No frame');
    validateFrame(first);
    let { revision } = first;
    let items = itemsOf(first.nodes);
    return {
      first: items,
      /** Send what a person did, as the page encodes it. Gives the items after it. */
      send(code: number) {
        if (!acceptsViewInput(items, code)) throw Error('The host does not take this input');
        const next = guest.input(revision, 0, code);
        validateFrame(next);
        revision = next.revision;
        return (items = itemsOf(next.nodes));
      },
      /** Whether the host refuses it, and the worker does not let it through to the answer either. */
      refuses(code: number) {
        if (acceptsViewInput(items, code)) return false;
        try {
          guest.inputMessage(revision, 0, code);
        } catch (error) {
          return (error as Error).message === 'Invalid input';
        }
        return false;
      },
    };
  } catch (error) {
    guest.dispose();
    throw error;
  }
}
/** Why a block is refused: by the compiler, or by the guest when it first runs. */
function refusal(body: string, state?: string) {
  try {
    open(body, state);
  } catch (error) {
    const { cause, message } = error as Error;
    return String((cause as Error | undefined)?.message ?? cause ?? message);
  }
  return undefined;
}
const sound = (...items: object[]) => view.safeParse({ type: 'view', items }).success;

test('table keys preserve selection after reordering, including numeric-looking IDs', () => {
  const { first, send } = open(
    '<table columns={["Name"]} rowKeys={n ? ["0","7"] : ["7","0"]} rows={n ? [["B"],["A"]] : [["A"],["B"]]} mark="0" onMark={setN} />'
  );
  expect(first[0].marks).toEqual([1]);
  expect(send(viewMark(0, 1))[0].marks).toEqual([0]);
  const table = { tag: 'table', depth: 0, head: ['A'], rows: [['a'], ['b']] };
  expect(sound({ ...table, rowKeys: ['A', 'A'] })).toBe(false);
  expect(sound({ ...table, rowKeys: ['A'] })).toBe(false);
  expect(sound({ ...table, rowKeys: ['A', 'B'] })).toBe(true);
});

test('only bounded, independent inputs can reach local views', () => {
  expect(
    sound({ tag: 'equation', depth: 0, original: 'x=0', onChange: 'callback' })
  ).toBe(false);
  expect(
    sound({
      tag: 'lineage',
      depth: 0,
      records: [
        ['A', 1],
        ['A', 2],
      ],
    })
  ).toBe(false);
  expect(sound({ tag: 'slice', depth: 0, offset: 4 })).toBe(false);
  expect(sound({ tag: 'unicode', depth: 0, original: '👩‍💻', limit: 16 })).toBe(true);
  expect(sound({ tag: 'unicode', depth: 0, original: 'a'.repeat(257) })).toBe(false);
  expect(sound({ tag: 'unicode', depth: 0, original: '', limit: -1 })).toBe(false);
  const motion = { tag: 'motion', depth: 0, mode: 'velocity' };
  expect(sound({ ...motion, points: [[0, 6], [4, -2]] })).toBe(true);
  expect(sound({ ...motion, points: [[0.008, 6], [0.009, -2]] })).toBe(true);
  expect(sound({ ...motion, points: [[9999, 6], [9999.00099, -2]] })).toBe(false);
  for (const points of [[[0, 1]], [[1, 2], [1, 2]], [[3, 1], [2, 4]], [[0, 1], [1e-10, 2]]])
    expect(sound({ ...motion, points })).toBe(false);
  expect(
    sound({
      tag: 'regions',
      depth: 0,
      before: 'https://example.org/a',
      boxes: [['A', 0, 0, 10, 10]],
    })
  ).toBe(false);
  expect(
    sound({
      tag: 'regions',
      depth: 0,
      before: 'a@1',
      boxes: [['A', 90, 0, 11, 10]],
    })
  ).toBe(false);
  expect(
    sound({ tag: 'balance', depth: 0, total: 5, terms: [['A', 0, 10]] })
  ).toBe(false);
  expect(sound({ tag: 'counterexample', depth: 0, length: 20 })).toBe(false);
  expect(
    sound({ tag: 'counterexample', depth: 0, length: 2, sample: 'AVV' })
  ).toBe(false);
  expect(
    sound({ tag: 'counterexample', depth: 0, length: 3, sample: 'AXV' })
  ).toBe(false);
  expect(
    sound({ tag: 'counterexample', depth: 0, length: 3, sample: 'AVV' })
  ).toBe(true);
  expect(
    sound({
      tag: 'edits',
      depth: 0,
      original: 'abc',
      source: 'x@1',
      changes: [['a', 'b']],
    })
  ).toBe(false);
  expect(sound({ tag: 'traces', depth: 0, before: 'a@1' })).toBe(false);
  expect(sound({ tag: 'equation', depth: 0, original: 'x=2' })).toBe(true);
});

describe('code', () => {
  test('a listing keeps its lines as they are written, between the tags or in a prop', () => {
    const { first } = open(
      '<code label="src/pagination.ts" language="ts" remove={[2]} add={[3]} mark="5-6" start={12}>{`export function pages(total: number, size: number) {\n  const count = Math.floor(total / size);\n  const count = Math.ceil(total / size);\n\n  if (count > 0) {\n    return { count };\n  }\n}`}</code>'
    );
    expect(first).toEqual([
      {
        tag: 'code',
        depth: 0,
        label: 'src/pagination.ts',
        language: 'ts',
        lines: [
          'export function pages(total: number, size: number) {',
          '  const count = Math.floor(total / size);',
          '  const count = Math.ceil(total / size);',
          '',
          '  if (count > 0) {',
          '    return { count };',
          '  }',
          '}',
        ],
        mark: [5, 6],
        add: [3],
        remove: [2],
        start: 12,
      },
    ]);
    // Text straight between the tags is not folded into one line, as it is elsewhere.
    expect(open('<code language="sh">\n  $ npm test\n    ok 12\n</code>').first[0].lines).toEqual(['$ npm test', '  ok 12']);
    expect(open('<code>{src}</code>', 'const src = "let a = 1\\nlet b = 2"').first[0].lines).toEqual(['let a = 1', 'let b = 2']);
    expect(open('<code value={"a\\n\\tb"} />').first[0].lines).toEqual(['a', '  b']);
  });
  test('the names models reach for mean the same', () => {
    expect(open('<code title="a.js" lang="js" code={"let a = 1\\nlet b"} highlight={[2]} showLineNumbers startLine={7} />').first).toEqual([
      { tag: 'code', depth: 0, label: 'a.js', language: 'js', lines: ['let a = 1', 'let b'], mark: [2], numbers: true, start: 7 },
    ]);
    expect(open('<code filename="a.py" source="x = 1" added={[1]} lineNumbers={false} />').first).toEqual([
      { tag: 'code', depth: 0, label: 'a.py', lines: ['x = 1'], add: [1], numbers: false },
    ]);
  });
  test('what does not fit a listing is left out, and what cannot be shown is refused in words', () => {
    // A mark on a line that is not there is no mark. A line both added and removed was added.
    expect(open('<code mark={9} add={[1]} remove={[1, 2]}>{`a\nb`}</code>').first).toEqual([
      { tag: 'code', depth: 0, lines: ['a', 'b'], add: [1], remove: [2] },
    ]);
    // A name too long for its line ends in an ellipsis.
    expect(open(`<code label="${'x'.repeat(130)}" value="a" />`).first[0].label).toBe('x'.repeat(119) + '\u2026');
    expect(refusal('<code lines={[{text:"a"}]} />')).toBe('code lines must be text');
    // A line too long for the page is whole in the listing, so that Copy gives all of it.
    expect(open(`<code value={"${'x'.repeat(5000)}"} />`).first[0].lines).toEqual(['x'.repeat(5000)]);
    expect(refusal('<code value={Array.from({length: 81}, (_, i) => "line " + i).join("\\n")} />')).toBe(
      'code holds up to 80 lines and this has 81: show the part that matters'
    );
    expect(refusal('<code value="a" language={[]} />')).toBe('code language must be text');
    expect(refusal('<code value="a" tone="bad" />')).toMatch(/^Invalid code prop tone/);
  });
  test('nothing is sent to it', () => {
    const { refuses } = open('<code value="a" mark={1} />');
    for (const code of [1, viewMark(0, 0), viewChart(0, 0, 1), viewChange(0, 1)]) expect(refuses(code)).toBe(true);
  });
});

describe('tokens', () => {
  const parts = '[["KBFI","Station"],[" ",""],["18012G22KT","Wind 180 at 12, gusting 22","warn"],[" ",""],["10SM","Visibility"]]';
  test('a string is taken apart, and with onMark a person picks the part to read about', () => {
    const { first, send, refuses } = open(`<tokens label="METAR" parts={${parts}} mark={n} onMark={setN} />`);
    expect(first).toEqual([
      {
        tag: 'tokens',
        depth: 0,
        label: 'METAR',
        parts: [['KBFI', 'Station'], [' ', ''], ['18012G22KT', 'Wind 180 at 12, gusting 22', 'warn'], [' ', ''], ['10SM', 'Visibility']],
        mark: 0,
        scrub: true,
      },
    ]);
    expect(send(viewMark(0, 2))[0].mark).toBe(2);
    expect(send(viewMark(0, 4))[0].mark).toBe(4);
    // A separator says nothing, so it cannot be picked. Nor can a part that is not there.
    for (const code of [viewMark(0, 1), viewMark(0, 5), viewMark(0, 0.5), viewChart(0, 1, 2), viewChange(0, 2), 1])
      expect(refuses(code)).toBe(true);
  });
  test('without onMark it is only read, and an empty handler is none', () => {
    for (const handler of ['', 'onMark={() => {}}', 'onChange={() => undefined}']) {
      const { first, refuses } = open(`<tokens parts={${parts}} mark={2} ${handler} />`);
      expect(first[0]).not.toHaveProperty('scrub');
      expect(first[0].mark).toBe(2);
      expect(refuses(viewMark(0, 0))).toBe(true);
    }
  });
  test('the names models reach for mean the same', () => {
    const { first, send } = open('<tokens title="URL" tokens={[{text:"https",meaning:"Scheme",tone:"success"},{text:"://"},"example.com"]} current={n} onChange={setN} />');
    expect(first).toEqual([
      { tag: 'tokens', depth: 0, label: 'URL', parts: [['https', 'Scheme', 'good'], ['://', ''], ['example.com', '']], mark: 0, scrub: true },
    ]);
    expect(send(viewMark(0, 0))[0].mark).toBe(0);
  });
  test('what cannot be shown is refused in words', () => {
    expect(refusal('<tokens label="a" />')).toBe('tokens needs parts, a list of [text, meaning]');
    expect(open(`<tokens parts={[["${'x'.repeat(601)}","${'y'.repeat(481)}"]]} />`).first[0].parts).toEqual([
      ['x'.repeat(599) + '\u2026', 'y'.repeat(479) + '\u2026'],
    ]);
    expect(refusal('<tokens parts={Array.from({length: 41}, (_, i) => ["p" + i, "part"])} />')).toBe(
      'tokens holds up to 40 parts and this has 41: join some or show fewer'
    );
    expect(refusal('<tokens parts={[["a","b"]]} onMark={3} />')).toBe('tokens onMark must be a function');
  });
});

describe('plot', () => {
  const stall =
    'lines={[["Stall speed", Array.from({length: 16}, (_, i) => [i * 5, Number((48 * Math.sqrt(1 / Math.cos(i * 5 * Math.PI / 180))).toFixed(1))])]]}';
  test('a route on six grid lines starts as a point and grows when the mark moves', () => {
    const { first, send } = open(
      '<plot label="Route" lines={[...grid, ["Route", path.slice(0, n + 1)]]} mark={n} step={1} onMark={setN} />',
      `const [n, setN] = useState(0)
      const grid = [0, 1, 2].flatMap(i => [["Row " + i, [[0,i],[2,i]]], ["Column " + i, [[i,0],[i,2]]]])
      const path = [[0,0],[1,0],[1,1]]`
    );
    expect(first[0].lines).toHaveLength(7);
    expect(first[0].lines?.[6]).toEqual(['Route', [[0, 0]]]);
    expect(send(viewMark(0, 2))[0].lines?.[6]).toEqual(['Route', [[0, 0], [1, 0], [1, 1]]]);
  });
  test('lines on two numeric axes, with a mark a person slides along x', () => {
    const { first, send, refuses } = open(
      `<plot label="Stall speed in a turn" x="Bank (°)" y="Stall speed (kt)" ${stall} rules={[["Wings level", "y", 48, "muted"]]} mark={bank} step={5} onMark={setBank} />`,
      'const [bank,setBank]=useState(45)'
    );
    expect(first[0]).toMatchObject({
      tag: 'plot',
      label: 'Stall speed in a turn',
      xTitle: 'Bank (°)',
      yTitle: 'Stall speed (kt)',
      rules: [['Wings level', 'y', 48, 'muted']],
      mark: 45,
      scrub: true,
      slide: [0, 75, 15],
      xMin: 0,
    });
    expect((first[0].lines as [string, [number, number][]][])[0][1].slice(0, 2)).toEqual([[0, 48], [5, 48.1]]);
    // The mark travels as the number of its step, and the answer gets the place.
    expect(send(viewMark(0, 12))[0].mark).toBe(60);
    expect(send(viewMark(0, 0))[0].mark).toBe(0);
    expect(send(viewMark(0, 15))[0].mark).toBe(75);
    for (const code of [viewMark(0, 16), viewMark(0, 2.5), viewHandle(0, 1, 1), viewChange(0, 30), 1]) expect(refuses(code)).toBe(true);
  });
  test('a region and a handle a person moves in two directions', () => {
    const { first, send, refuses } = open(
      '<plot label="CG envelope" x="CG (in)" y="Weight (lb)" areas={[["Normal", [[35,1500],[35,1950],[41,2550],[47.3,2550],[47.3,1500]], "good"]]} xMin={33} xMax={49} yMin={1400} yMax={2700} handle={cg} stepX={0.1} stepY={10} onDrag={(x, y) => setCg([x, y])} />',
      'const [cg,setCg]=useState([41.5, 2350])'
    );
    expect(first[0]).toMatchObject({ handle: [41.5, 2350], drag: true, grid: [33, 49, 160, 1400, 2700, 130] });
    expect(first[0]).not.toHaveProperty('scrub');
    expect(send(viewHandle(0, 20, 60))[0].handle).toEqual([35, 2000]);
    expect(send(viewHandle(0, 160, 130))[0].handle).toEqual([49, 2700]);
    expect(send(viewHandle(0, 0, 0))[0].handle).toEqual([33, 1400]);
    expect(send(viewHandle(0, 87, 3))[0].handle).toEqual([41.7, 1430]);
    for (const code of [viewHandle(0, 161, 0), viewHandle(0, 0, 131), viewMark(0, 3), viewChart(0, 2, 5)]) expect(refuses(code)).toBe(true);
  });
  // The steps of a mark are counted, so the range of the axis does not matter.
  test.each([
    ['altitude in feet', '[[0, 0], [40000, 300]]', 0, 40000],
    ['strain', '[[0, 0], [0.002, 300]]', 0, 0.002],
    ['either side of zero', '[[-0.5, 1], [0.5, 3]]', -0.5, 0.5],
    ['a large amount', '[[0, 1], [5e7, 3]]', 0, 5e7],
  ])('a mark comes back exactly on an axis of %s', (_, points, low, high) => {
    const { first, send } = open(`<plot label="a" lines={[["a", ${points}]]} mark={at} onMark={setAt} />`, `const [at,setAt]=useState(${low})`);
    const [from, to, count] = first[0].slide ?? [NaN, NaN, 0];
    expect([from, to]).toEqual([low, high]);
    expect(count).toBeGreaterThanOrEqual(50);
    const places = [0, 1, Math.floor(count / 3), count - 1, count].map((n) => send(viewMark(0, n))[0].mark as number);
    expect(places[0]).toBe(low);
    expect(places[4]).toBe(high);
    // Evenly spaced, each a number of few digits, none of them twice.
    expect(new Set(places).size).toBe(5);
    expect(places[1]).toBe(Number((low + (high - low) / count).toPrecision(12)));
    for (const at of places) expect(String(at).length).toBeLessThan(12);
  });
  test('the step asked for is the one the mark takes, also on a long axis, and it reaches the end', () => {
    const { first, send, refuses } = open(
      '<plot x="Altitude (ft)" lines={[["a", [[0, 0], [20000, 4]]]]} mark={n} step={1} onMark={setN} />',
      'const [n,setN]=useState(1000)'
    );
    expect(first[0].slide).toEqual([0, 20000, 20000]);
    for (const at of [100, 101, 19999, 20000]) expect(send(viewMark(0, at))[0].mark).toBe(at);
    expect(refuses(viewMark(0, 20001))).toBe(true);
    // And where the end is no whole number of steps from the start.
    const uneven = open('<plot lines={[["a", [[0, 0], [47, 4]]]]} mark={n} step={10} onMark={setN} />', 'const [n,setN]=useState(0)');
    expect(uneven.first[0].slide).toEqual([0, 47, 5, 10]);
    expect([4, 5].map((at) => uneven.send(viewMark(0, at))[0].mark)).toEqual([40, 47]);
    expect(uneven.refuses(viewMark(0, 6))).toBe(true);
  });
  test('a line keeps its gaps on the way to the page, and one that is broken otherwise is stopped there', () => {
    const { first } = open('<plot lines={[["a", [[0, 1], [1, null], [2, null], [3, 4], [4, null]]]]} />');
    expect(first[0].lines).toEqual([['a', [[0, 1], [1, null], [3, 4]]]]);
  });
  test('a handle comes back exactly on large and small axes', () => {
    const { first, send } = open(
      '<plot label="a" areas={[["a", [[0, 0], [40000, 0], [40000, 0.002]]]]} handle={at} onDrag={(x, y) => setAt([x, y])} />',
      'const [at,setAt]=useState([0, 0])'
    );
    expect(first[0].grid).toEqual([0, 40000, 160, 0, 0.002, 100]);
    expect(send(viewHandle(0, 1, 1))[0].handle).toEqual([250, 0.00002]);
    expect(send(viewHandle(0, 159, 99))[0].handle).toEqual([39750, 0.00198]);
    expect(send(viewHandle(0, 160, 100))[0].handle).toEqual([40000, 0.002]);
  });
  test('the names models reach for mean the same, and what is left out is worked out', () => {
    const { first, send } = open(
      '<plot title="Climb" xLabel="Time (min)" yLabel="Altitude (ft)" series={[{name: "Climb", points: [{x: 0, y: 0}, {x: 10, y: 5000}]}]} markers={[["Top", 10, 5000]]} limits={[["Ceiling", 6000]]} mark={n} onChange={setN} />'
    );
    expect(first[0]).toMatchObject({
      label: 'Climb',
      xTitle: 'Time (min)',
      yTitle: 'Altitude (ft)',
      lines: [['Climb', [[0, 0], [10, 5000]]]],
      dots: [['Top', 10, 5000]],
      rules: [['Ceiling', 'y', 6000]],
      scrub: true,
      slide: [0, 10, 100],
    });
    expect(send(viewMark(0, 25))[0].mark).toBe(2.5);
    // Points alone are one line, and a plot without a name takes that of what it draws.
    expect(open('<plot points={[[0, 1], [1, 2], [2, 4]]} />').first[0]).toMatchObject({ label: 'Plot', lines: [['', [[0, 1], [1, 2], [2, 4]]]] });
    expect(open('<plot y="Speed (kt)" x="Time (s)" lines={[["a", [[0, 1], [1, 2]]]]} />').first[0].label).toBe('Speed (kt) against Time (s)');
    // One handler on a plot with a handle means the handle.
    expect(open('<plot label="a" dots={[["a", 1, 1]]} handle={[0.5, 0.5]} onChange={(x, y) => setN(x)} />').first[0]).toMatchObject({ drag: true });
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<plot label="a" />')).toBe('plot lines: there is nothing to draw: give lines, areas or dots');
    expect(refusal('<plot label="a" lines={[["a", [[0, 1], [1, "high"]]]]} />')).toBe(
      'plot lines: "a" has a point that is not two finite numbers, at place 2. Write null for a value that is missing'
    );
    expect(refusal('<plot label="a" areas={[["a", [[0, 1], [1, 2]]]]} />')).toBe('plot areas: "a" needs 3 points or more, and has 2');
    expect(refusal('<plot label="a" logY lines={[["a", [[0, 0], [1, 2]]]]} />')).toBe(
      'plot logY: "a" has the value 0, and a log axis has no place for zero or less'
    );
    expect(refusal('<plot label="a" lines={[["a", [[0, 1], [1, 2]]]]} onMark="yes" />')).toBe('plot onMark: expected a function');
    expect(refusal('<plot label="a" lines={Array.from({length: 13}, (_, i) => ["l" + i, [[0, i], [1, i]]])} />')).toBe(
      'plot lines: takes at most 12, and this has 13'
    );
  });
});

describe('graph', () => {
  const tree = 'nodes={["main", "parse", "emit", ["write", "good"]]} edges={[["main", "parse"], ["main", "emit"], [2, 3, "then"]]}';
  test('nodes and the lines between them, with nodes a person presses', () => {
    const { first, send, refuses } = open(`<graph label="Calls" layout="tree" ${tree} mark={n} onPress={setN} />`);
    expect(first).toEqual([
      {
        tag: 'graph',
        depth: 0,
        label: 'Calls',
        press: true,
        nodes: [['main', ''], ['parse', ''], ['emit', ''], ['write', 'good']],
        edges: [[0, 1, ''], [0, 2, ''], [2, 3, 'then']],
        layout: 'tree',
        marked: [0],
      },
    ]);
    expect(send(viewMark(0, 3))[0].marked).toEqual([3]);
    expect(send(viewMark(0, 0))[0].marked).toEqual([0]);
    // It is not one button: a press says which node.
    for (const code of [1, viewMark(0, 4), viewMark(0, 1.5), viewChart(0, 1, 0), viewChange(0, 1)]) expect(refuses(code)).toBe(true);
  });
  test('a mark is one node or a path, and without onPress nothing is pressed', () => {
    const { first, refuses } = open(`<graph ${tree} mark={["main", "emit", "write"]} directed={false} />`);
    expect(first[0]).toMatchObject({ marked: [0, 2, 3], directed: false, layout: 'flow' });
    expect(first[0]).not.toHaveProperty('press');
    expect(refuses(viewMark(0, 1))).toBe(true);
    expect(refuses(1)).toBe(true);
  });
  test('the names models reach for mean the same', () => {
    expect(
      open('<graph title="States" vertices={[{id: "a", label: "Idle"}, {id: "b", label: "Busy", color: "red"}]} links={[{from: "a", to: "b", label: "start"}, {source: "b", target: "a"}]} highlight="Busy" type="ring" />').first
    ).toEqual([
      { tag: 'graph', depth: 0, label: 'States', nodes: [['Idle', ''], ['Busy', 'bad']], edges: [[0, 1, 'start'], [1, 0, '']], layout: 'ring', marked: [1] },
    ]);
    // A layout it does not know is a flow.
    expect(open('<graph nodes={["A", "B"]} edges={[[0, 1]]} layout="dagre" direction="LR" />').first[0].layout).toBe('flow');
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<graph label="a" />')).toBe('graph nodes: expected a list of 1 to 40 texts, like nodes={["A","B"]}');
    expect(refusal('<graph nodes={["A", "B"]} edges={[["A", "C"]]} />')).toBe(
      'graph edges[0]: "C" is not a node. Write [from, to] and name a node by its position, 0 to 1, or by its exact text'
    );
    expect(refusal('<graph nodes={Array.from({length: 41}, (_, i) => "n" + i)} />')).toBe(
      'graph nodes: 41 nodes are too many to read. Draw 40 or fewer'
    );
    expect(refusal('<graph nodes={["A"]} edges="A-B" />')).toBe(
      'graph edges: expected a list of [from, to] or [from, to, text], like edges={[[0,1],[1,2,"next"]]}'
    );
    expect(refusal('<graph nodes={["A"]} onPress="go" />')).toBe('graph onPress: expected a function, like onPress={(i)=>setPicked(i)}');
  });
});

describe('sequence', () => {
  const calls = 'messages={[["Browser", "Server", "GET /"], ["Server", "Database", "query"], ["Database", "Server", "rows", "reply"], ["Server", "Server", "render", "note"], ["Server", "Browser", "200 OK", "reply"]]}';
  test('who says what to whom, stepped through with onMark', () => {
    const { first, send, refuses } = open(`<sequence label="A page load" actors={["Browser", "Server", "Database"]} ${calls} mark={n} onMark={setN} />`);
    expect(first).toEqual([
      {
        tag: 'sequence',
        depth: 0,
        label: 'A page load',
        mark: 0,
        scrub: true,
        actors: ['Browser', 'Server', 'Database'],
        messages: [[0, 1, 'GET /', ''], [1, 2, 'query', ''], [2, 1, 'rows', 'reply'], [1, 1, 'render', 'note'], [1, 0, '200 OK', 'reply']],
      },
    ]);
    expect(send(viewMark(0, 1))[0].mark).toBe(1);
    expect(send(viewMark(0, 4))[0].mark).toBe(4);
    for (const code of [viewMark(0, 5), viewMark(0, 0.5), viewChart(0, 1, 1), 1]) expect(refuses(code)).toBe(true);
  });
  test('whoever speaks is an actor, named or not, and an arrow written out is a message', () => {
    // No list of actors at all.
    expect(open(`<sequence ${calls} />`).first[0].actors).toEqual(['Browser', 'Server', 'Database']);
    // One the list left out joins it.
    const { first } = open(`<sequence actors={["Browser", "Server"]} ${calls} />`);
    expect(first[0].actors).toEqual(['Browser', 'Server', 'Database']);
    expect(first[0]).not.toHaveProperty('scrub');
    expect(open('<sequence participants={[{name: "A"}, {name: "B"}]} steps={["A -> B: hello", "B --> A: hi", {from: "A", to: "B", text: "bye"}]} current={1} />').first).toEqual([
      { tag: 'sequence', depth: 0, mark: 1, actors: ['A', 'B'], messages: [[0, 1, 'hello', ''], [1, 0, 'hi', 'reply'], [0, 1, 'bye', '']] },
    ]);
    // Spaces around the arrow and the colon are not part of a name or of what is said.
    expect(open('<sequence messages={["Class  ->  Sass :  compiles", "Sass→Class:done"]} />').first[0]).toMatchObject({
      actors: ['Class', 'Sass'],
      messages: [[0, 1, 'compiles', ''], [1, 0, 'done', '']],
    });
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<sequence actors={["A", "B"]} messages={[[0, 2, "x"]]} />')).toBe(
      'sequence messages[0]: 2 is not an actor. Write [from, to, text] and name an actor by its position, 0 to 1, or by its exact name. There is room for 6 actors'
    );
    expect(refusal('<sequence actors={["A", "B", "C", "D", "E", "F"]} messages={[["A", "G", "x"]]} />')).toMatch(
      /^sequence messages\[0\]: "G" is not an actor\./
    );
    expect(refusal('<sequence actors={["A", "B", "C", "D", "E", "F", "G"]} messages={[]} />')).toBe(
      'sequence actors: 7 actors are too many to read side by side. Draw 6 or fewer'
    );
    expect(refusal('<sequence actors={["A"]} messages="A to B" />')).toBe(
      'sequence messages: expected a list of [from, to, text], like messages={[["Client","Server","Hello"]]}'
    );
    expect(refusal('<sequence actors={["A", "B"]} messages={[["A", "B", {}]]} />')).toBe(
      'sequence messages[0]: expected text for what is said, like [from, to, "Hello"]'
    );
    expect(refusal('<sequence actors={["A", "B"]} messages={[[0, 1, "x"]]} onMark={1} />')).toBe(
      'sequence onMark: expected a function, like onMark={(i)=>setStep(i)}'
    );
  });
});

describe('meter', () => {
  test('one number against its range, with zones and named places', () => {
    const { first, refuses } = open(
      '<meter label="Crosswind" value={11.6} max={25} unit="kt" zones={[[12, "good"], [15, "warn"], [25, "bad"]]} marks={[[12, "Personal limit"], [15, "Demonstrated", "bad"]]} />'
    );
    expect(first).toEqual([
      {
        tag: 'meter',
        depth: 0,
        label: 'Crosswind',
        kind: 'bar',
        min: 0,
        max: 25,
        value: 11.6,
        unit: 'kt',
        zones: [[0, 12, 'good'], [12, 15, 'warn'], [15, 25, 'bad']],
        marks: [[12, 'Personal limit'], [15, 'Demonstrated', 'bad']],
      },
    ]);
    // It is only read.
    for (const code of [1, viewMark(0, 12), viewChart(0, 0, 5), viewChange(0, 5)]) expect(refuses(code)).toBe(true);
  });
  test('parts that add up against a capacity are a stack', () => {
    expect(open('<meter label="Fuel" unit="gal" max={53} parts={[["Taxi", 1.4, "muted"], ["Trip", 24], ["Reserve", 6.4, "warn"]]} />').first).toEqual([
      { tag: 'meter', depth: 0, label: 'Fuel', kind: 'stack', min: 0, max: 53, unit: 'gal', parts: [['Taxi', 1.4, 'muted'], ['Trip', 24], ['Reserve', 6.4, 'warn']] },
    ]);
  });
  test('the names models reach for mean the same, and a name left out is filled in', () => {
    expect(open('<meter title="CPU" type="gauge" current="72" capacity={100} units="%" valueText="72 percent" bands={[{to: 60, tone: "green"}, {from: 60, to: 100, color: "red"}]} ticks={[{at: 90, label: "Alert"}]} />').first).toEqual([
      {
        tag: 'meter',
        depth: 0,
        label: 'CPU',
        kind: 'dial',
        min: 0,
        max: 100,
        value: 72,
        unit: '%',
        display: '72 percent',
        zones: [[0, 60, 'good'], [60, 100, 'bad']],
        marks: [[90, 'Alert']],
      },
    ]);
    expect(open('<meter value={3} />').first[0]).toMatchObject({ label: 'Value', min: 0, max: 100 });
    expect(open('<meter parts={[["a", 1], ["b", 2]]} />').first[0].label).toBe('Total');
    // Where zones end, without what they mean: places on the scale and no colors.
    expect(open('<meter label="CPU" value={72} max={100} thresholds={[60, 85]} />').first[0]).toMatchObject({ marks: [[60, ''], [85, '']], max: 100 });
    expect(open('<meter label="CPU" value={72} max={100} thresholds={[60, 85]} />').first[0]).not.toHaveProperty('zones');
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<meter label="a" />')).toBe('meter: value is missing. Give value, or parts');
    expect(refusal('<meter label="a" value="high" />')).toBe('meter: value must be a number');
    expect(refusal('<meter label="a" parts={[["a", -1]]} />')).toBe('meter: the amount of a part cannot be negative');
    expect(refusal('<meter label="a" value={1} zones={Array.from({length: 9}, (_, i) => [i + 1, "good"])} />')).toBe('meter: at most 8 zones');
    expect(refusal('<meter label="a" value={1} onChange={setN} />')).toMatch(/^Invalid meter prop onChange/);
  });
});

describe('timeline', () => {
  const taf = 'spans={[["VFR", "12:00", "18:00", "good"], ["IFR", "18:00", "23:00", "bad", "BKN008"], ["Front", "17:30"]]}';
  test('spans along an axis of time, with a mark a person slides', () => {
    const { first, send, refuses } = open(`<timeline label="Forecast" ${taf} mark={at} onMark={setAt} />`, 'const [at,setAt]=useState(840)');
    expect(first).toEqual([
      {
        tag: 'timeline',
        depth: 0,
        label: 'Forecast',
        format: 'clock',
        min: 720,
        max: 1380,
        spans: [['VFR', 720, 1080, 'good'], ['IFR', 1080, 1380, 'bad', 'BKN008'], ['Front', 1050, 1050, 'signal']],
        mark: 840,
        scrub: true,
        step: 5,
      },
    ]);
    // The mark travels as the number of its step from the start.
    expect(send(viewMark(0, 3))[0].mark).toBe(735);
    expect(send(viewMark(0, 132))[0].mark).toBe(1380);
    expect(send(viewMark(0, 0))[0].mark).toBe(720);
    for (const code of [viewMark(0, 133), viewMark(0, 1.5), viewMark(0, -1), viewChart(0, 1, 3), viewChange(0, 800), 1])
      expect(refuses(code)).toBe(true);
  });
  // An amount in thousandths could not say these places. The number of a step can.
  test.each([
    ['altitude in feet', 0, 40000],
    ['seconds', 0, 0.002],
    ['a day of minutes', 0, 1440],
    ['either side of zero', -0.5, 0.5],
    ['a large amount', 0, 9e7],
  ])('a mark comes back exactly on an axis of %s', (_, low, high) => {
    const { first, send } = open(`<timeline label="a" spans={[["a", ${low}, ${high}]]} mark={at} onMark={setAt} />`, `const [at,setAt]=useState(${low})`);
    const { min = NaN, max = NaN, step = NaN } = first[0];
    expect([min, max]).toEqual([low, high]);
    const count = stepCount(min, max, step);
    expect(count).toBeGreaterThanOrEqual(50);
    for (const n of [0, 1, 7, Math.floor(count / 3), count - 1, count]) {
      const at = send(viewMark(0, n))[0].mark;
      // What the page works out for the step is what the answer is given.
      expect(at).toBe(stepPlace(min, max, step, n));
      expect(String(at).length).toBeLessThan(12);
    }
    expect(send(viewMark(0, count))[0].mark).toBe(high);
    expect(send(viewMark(0, 1))[0].mark).not.toBe(low);
  });
  test('the names models reach for mean the same, and a name left out is filled in', () => {
    expect(open('<timeline title="Day" events={[{name: "Work", start: "09:00", end: "17:00", color: "blue"}, {label: "Lunch", from: "12:00", to: "13:00"}]} now="10:30" />').first).toEqual([
      { tag: 'timeline', depth: 0, label: 'Day', format: 'clock', min: 540, max: 1020, spans: [['Work', 540, 1020, 'info'], ['Lunch', 720, 780, 'signal']], mark: 630 },
    ]);
    expect(open('<timeline spans={[["a", 1, 2]]} />').first[0].label).toBe('Timeline');
    // A span that ends before it begins runs past midnight.
    expect(open('<timeline label="Night" spans={[["Sleep", "22:00", "06:00"]]} />').first[0]).toMatchObject({ min: 1320, max: 1800 });
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<timeline label="a" />')).toBe('Expected a list of spans');
    expect(refusal('<timeline label="a" spans={[[null, 1, 2]]} />')).toBe('timeline: spans are [name, from, to]');
    expect(refusal('<timeline label="a" spans={[["a", "soon", 2]]} />')).toBe('timeline: the start of a span must be a number, a time such as "14:30" or a date such as "2022-09-17"');
    expect(refusal('<timeline label="a" spans={Array.from({length: 25}, (_, i) => ["s" + i, i, i + 1])} />')).toBe('timeline: at most 24 spans');
  });
});

describe('formula', () => {
  test('mathematics between the tags, in a prop, or as the lines of a derivation', () => {
    expect(open('<formula label="Lift">L = 1/2 rho V^2 S C_L</formula>').first).toEqual([
      { tag: 'formula', depth: 0, label: 'Lift', lines: ['L = 1/2 rho V^2 S C_L'] },
    ]);
    // Each line between the tags is a line of the derivation.
    expect(open('<formula>\n  T(n) = 2 T(n/2) + n\n  T(n) = O(n log n)\n</formula>').first[0].lines).toEqual(['T(n) = 2 T(n/2) + n', 'T(n) = O(n log n)']);
    expect(open('<formula lines={["a = b", "b = c", "a = c"]} mark={2} />').first).toEqual([
      { tag: 'formula', depth: 0, lines: ['a = b', 'b = c', 'a = c'], mark: 2 },
    ]);
    // LaTeX in a template keeps its backslashes and braces.
    expect(open('<formula>{`L = \\\\frac{1}{2} \\\\rho V^2`}</formula>').first[0].lines).toEqual(['L = \\frac{1}{2} \\rho V^2']);
  });
  test('the names models reach for mean the same, and a mark on no line is none', () => {
    expect(open('<formula title="Pythagoras" tex="a^2 + b^2 = c^2" />').first).toEqual([
      { tag: 'formula', depth: 0, label: 'Pythagoras', lines: ['a^2 + b^2 = c^2'] },
    ]);
    expect(open('<formula steps={["a = b", "b = c"]} current={1} />').first[0]).toMatchObject({ lines: ['a = b', 'b = c'], mark: 1 });
    expect(open('<formula lines={["a = b"]} mark={5} />').first[0]).not.toHaveProperty('mark');
  });
  test('what cannot be drawn is refused in words, and nothing is sent to it', () => {
    expect(refusal('<formula />')).toBe('formula: value needs a formula');
    expect(refusal('<formula lines="a = b" />')).toBe('formula: lines must be a list of formulas');
    expect(refusal('<formula lines={Array.from({length: 13}, (_, i) => "a = " + i)} />')).toBe('formula: lines holds at most 12 lines, not 13');
    expect(refusal(`<formula value="${'x'.repeat(1001)}" />`)).toMatch(/^formula: line 1 is longer than 1000 characters and cannot be cut/);
    const { refuses } = open('<formula lines={["a = b", "b = c"]} mark={0} />');
    for (const code of [1, viewMark(0, 1), viewChange(0, 1)]) expect(refuses(code)).toBe(true);
  });
});

describe('steps', () => {
  const items = 'items={["Pitch for best glide", ["Pick a field", "Into the wind"], "Run the checklist"]}';
  test('a checklist can use its own boolean list setter directly', () => {
    const { send } = open(
      `<steps ${items} checked={done} onChange={setDone} />`,
      'const [done,setDone]=useState([false, false, false])'
    );
    expect(send(viewChart(0, 1, 1))[0].done).toEqual([false, true, false]);
    expect(send(viewChart(0, 2, 1))[0].done).toEqual([false, true, true]);
    expect(send(viewChart(0, 1, 0))[0].done).toEqual([false, false, true]);
  });
  test('a setter for a different state still receives the step index', () => {
    const { send } = open(`<steps ${items} checked={[n===0, n===1, n===2]} onChange={setN} />`);
    expect(send(viewChart(0, 2, 1))[0].done).toEqual([false, false, true]);
  });
  test('a checklist: every tick goes to the answer with the whole list', () => {
    const { first, send, refuses } = open(
      `<steps label="Engine failure" ${items} checked={done} onChange={(i, on, list) => setDone(list)} />`,
      'const [done,setDone]=useState([false, false, false])'
    );
    expect(first).toEqual([
      {
        tag: 'steps',
        depth: 0,
        label: 'Engine failure',
        change: true,
        items: [['Pitch for best glide', ''], ['Pick a field', 'Into the wind'], ['Run the checklist', '']],
        done: [false, false, false],
      },
    ]);
    expect(send(viewChart(0, 1, 1))[0].done).toEqual([false, true, false]);
    expect(send(viewChart(0, 2, 1))[0].done).toEqual([false, true, true]);
    expect(send(viewChart(0, 1, 0))[0].done).toEqual([false, false, true]);
    // A step that is not there, a tick that is neither on nor off, and a mark where steps are ticked.
    for (const code of [viewChart(0, 3, 1), viewChart(0, 0, 2), viewChart(0, 0, 0.5), viewChart(0, 0, -1), viewChange(0, 1), 1])
      expect(refuses(code)).toBe(true);
  });
  test('the handler of a checklist gets the place and whether it is on', () => {
    const { send } = open(
      `<steps ${items} checked={[n === 1, n === 2, n === 3]} onChange={(i, on) => setN(on ? i + 1 : 0)} />`
    );
    expect(send(viewChart(0, 2, 1))[0].done).toEqual([false, false, true]);
    expect(send(viewChart(0, 2, 0))[0].done).toEqual([false, false, false]);
  });
  test('a walk through: onMark makes each step a button', () => {
    const { first, send, refuses } = open(`<steps ${items} mark={n} onMark={setN} />`);
    expect(first[0]).toMatchObject({ mark: 0, scrub: true });
    expect(first[0]).not.toHaveProperty('change');
    expect(send(viewMark(0, 2))[0].mark).toBe(2);
    for (const code of [viewMark(0, 3), viewMark(0, 0.5), viewChart(0, 1, 1), 1]) expect(refuses(code)).toBe(true);
  });
  test('the names models reach for mean the same, and what is left out is filled in', () => {
    expect(open('<steps title="Flow" steps={[{title: "Pitch", detail: "68 KIAS"}, {text: "Field", description: "Into wind"}]} current={1} />').first).toEqual([
      { tag: 'steps', depth: 0, label: 'Flow', mark: 1, items: [['Pitch', '68 KIAS'], ['Field', 'Into wind']] },
    ]);
    // A list that is too short, or not there, is filled with steps that are not done.
    expect(open('<steps items={["a", "b", "c"]} done={[true]} onChange={(i) => setN(i)} />').first[0].done).toEqual([true, false, false]);
    expect(open('<steps items={["a", "b"]} onChange={(i) => setN(i)} />').first[0].done).toEqual([false, false]);
    // With both handlers it is a checklist, and the mark is only shown.
    const both = open('<steps items={["a", "b"]} mark={1} onMark={setN} checked={[true, false]} onChange={(i) => setN(i)} />');
    expect(both.first[0]).toMatchObject({ change: true, mark: 1 });
    expect(both.first[0]).not.toHaveProperty('scrub');
    expect(open('<steps items={["a", "b"]} mark={7} />').first[0]).not.toHaveProperty('mark');
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<steps label="a" />')).toBe('steps: items needs at least one step, like items={["First", ["Second", "more about it"]]}');
    expect(refusal('<steps items="Pitch, then pick a field" />')).toBe('steps: items must be a list of steps');
    expect(refusal('<steps items={Array.from({length: 25}, (_, i) => "s" + i)} />')).toBe('steps: items holds at most 24 steps, not 25');
    // Too many words are cut where they are drawn, and never cost the list.
    expect(open(`<steps items={[["a", "${'x'.repeat(601)}"]]} />`).first[0]).toMatchObject({ items: [['a', 'x'.repeat(599) + '\u2026']] });
    expect(refusal('<steps items={["a"]} checked="yes" onChange={(i) => setN(i)} />')).toBe(
      'steps: checked must be a list of true and false, one for each step'
    );
    expect(refusal('<steps items={["a"]} onMark="go" />')).toBe('steps: onMark must be a function');
  });
});

describe('map', () => {
  const state = 'const [at,setAt]=useState([225,8]); const [heard,setHeard]=useState("none")';
  const body =
    '<stack><map label="Pattern at KXYZ" unit="NM" places={[["KXYZ",0,0],["ABC",90,10,"vor"],["You",at[0],at[1],"aircraft",45]]} tracks={[["Final",[["KXYZ",90,3],"KXYZ"],"dash","info"]]} rings={[["KXYZ",5]]} runways={[["KXYZ",270,0.9,"27"]]} wind={[240,18]} step={0.5} onMove={(b,r)=>{setAt([b,r]);setHeard(b+" at "+r)}} /><facts rows={[["Heard",heard]]} /></stack>';
  test('places by bearing and range, and an aircraft a person moves', () => {
    const { first, send, refuses } = open(body, state);
    expect(first[1]).toEqual({
      tag: 'map',
      depth: 1,
      label: 'Pattern at KXYZ',
      unit: 'NM',
      // East and north of the center, in the unit of the map.
      places: [['KXYZ', 0, 0, 'airport'], ['ABC', 10, 0, 'vor'], ['You', -5.65685424949, -5.65685424949, 'aircraft', 45]],
      tracks: [['Final', [[3, 0], [0, 0]], 'dash', 'info']],
      rings: [[0, 0, 5, '5 NM']],
      runways: [[0, 0, 270, 0.9, '27']],
      wind: [240, 18, 'kt'],
      move: 2,
      drag: true,
      step: 0.5,
    });
    // The bearing in whole degrees and the range in steps, as the handle of a plot travels.
    let next = send(viewHandle(1, 90, 10));
    expect(next[1].places?.[2]).toEqual(['You', 5, 0, 'aircraft', 45]);
    expect(next[2].rows).toEqual([['Heard', '90 at 5']]);
    next = send(viewHandle(1, 359, 3));
    expect(next[2].rows).toEqual([['Heard', '359 at 1.5']]);
    // North is 0 for the answer, and so is the center.
    next = send(viewHandle(1, 0, 0));
    expect(next[1].places?.[2]).toEqual(['You', 0, 0, 'aircraft', 45]);
    expect(next[2].rows).toEqual([['Heard', '0 at 0']]);
    expect(send(viewHandle(1, 0, 9999))[2].rows).toEqual([['Heard', '0 at 4999.5']]);
    // No bearing is a full turn, and a map has no mark to slide.
    expect(refuses(viewHandle(1, 360, 4))).toBe(true);
    expect(refuses(viewMark(1, 4))).toBe(true);
    expect(refuses(viewChart(1, 2, 4))).toBe(true);
    expect(refuses(viewChange(1, 4))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('the step is the same wherever the aircraft goes, so a move means the same in the next frame', () => {
    const { first, send } = open(
      '<map label="Where" places={[["ABC",0,0,"vor"],["DEF",90,40,"vor"],["You",at[0],at[1],"aircraft"]]} onMove={(b,r)=>setAt([b,r])} />',
      'const [at,setAt]=useState([225,8])'
    );
    // A hundredth of the way across what stays where it is, as a number that reads well.
    expect(first[0].step).toBe(0.2);
    for (const [bearing, steps] of [[10, 1], [200, 900], [90, 200], [0, 0]]) {
      const [item] = send(viewHandle(0, bearing, steps));
      expect(item.step).toBe(0.2);
      const [, x, y] = item.places?.[2] ?? [];
      expect(Math.hypot(Number(x), Number(y))).toBeCloseTo(steps * 0.2, 9);
    }
  });
  test('tracks that turn, arcs, rays and sectors are worked out for the page', () => {
    const { first, refuses } = open(
      '<map label="Hold at ABC" unit="NM" places={[["ABC",0,0,"vor"]]} tracks={[["Hold",["hold","ABC",90,"right",4]]]} arcs={[["ABC",10,250,290,"10 DME arc"]]} rays={[["ABC",270,12,"R-270"]]} sectors={[["ABC",6,20,90,"Direct","good"]]} span={30} center="ABC" />'
    );
    expect(first).toEqual([
      {
        tag: 'map',
        depth: 0,
        label: 'Hold at ABC',
        unit: 'NM',
        span: 30,
        center: [0, 0],
        places: [['ABC', 0, 0, 'vor']],
        // A racetrack: the inbound leg, two half turns and the outbound leg.
        tracks: [['Hold', [[0, 0], [0, -2.54647908948, 180], [-4, -2.54647908948], [-4, 0, 180], [0, 0]], 'solid']],
        arcs: [[0, 0, 10, 250, 290, '10 DME arc']],
        rays: [[0, 0, 270, 12, 'R-270']],
        sectors: [[0, 0, 6, 20, 90, 'Direct', 'good']],
      },
    ]);
    // Nothing moves on it, so nothing is sent to it.
    expect(refuses(viewHandle(0, 90, 10))).toBe(true);
  });
  test('without onMove it is only read, an empty handler is none, and disabled takes nothing', () => {
    const still = '<map label="x" places={[["A",0,0],["You",10,2,"aircraft"]]}';
    for (const handler of ['', ' onMove={() => {}}']) {
      const { first, refuses } = open(still + handler + ' />');
      expect(first[0]).not.toHaveProperty('drag');
      expect(first[0]).not.toHaveProperty('move');
      expect(first[0]).not.toHaveProperty('step');
      expect(refuses(viewHandle(0, 90, 10))).toBe(true);
    }
    const off = open(still + ' onMove={(b, r) => setN(r)} disabled />');
    expect(off.first[0]).toMatchObject({ drag: true, move: 1, disabled: true });
    expect(off.refuses(viewHandle(0, 90, 10))).toBe(true);
  });
  test('the names models reach for mean the same', () => {
    const { first, send } = open(
      '<map title="Hold" units="NM" fixes={[["ABC",0,0,"vor"],{name:"Plane",bearing:at[0],range:at[1],kind:"aircraft"}]} routes={[["Out",["ABC",[90,4]]]]} circles={[["ABC",5,"5 NM","#0af"]]} radials={[["ABC",183]]} runway={["ABC",90,"9"]} movable="Plane" onDrag={(b,r)=>setAt([b,r])} />',
      'const [at,setAt]=useState([0,3])'
    );
    expect(first[0]).toEqual({
      tag: 'map',
      depth: 0,
      label: 'Hold',
      unit: 'NM',
      places: [['ABC', 0, 0, 'vor'], ['Plane', 0, 3, 'aircraft']],
      tracks: [['Out', [[0, 0], [4, 0]], 'solid']],
      rings: [[0, 0, 5, '5 NM', '#00aaff']],
      rays: [[0, 0, 183, 7.07106781187, '183°']],
      runways: [[0, 0, 90, 0, '9']],
      move: 1,
      drag: true,
      step: 0.1,
    });
    expect(send(viewHandle(0, 180, 20))[0].places?.[1]).toEqual(['Plane', 0, -2, 'aircraft']);
    // A label left out is filled in, and a place that is named can be the one that moves.
    expect(open('<map places={[["A",0,0]]} rings={[["A",3]]} />').first[0].label).toBe('Map');
    const named = open(
      '<map label="x" places={[["A",0,0],["B",["A",at[0],at[1]],"fix"],["C",0,20]]} move="B" step={1} onMove={(b,r)=>setAt([b,r])} />',
      'const [at,setAt]=useState([90,5])'
    );
    expect(named.first[0]).toMatchObject({ move: 1, step: 1, places: [['A', 0, 0, 'airport'], ['B', 5, 0, 'fix'], ['C', 0, 20, 'airport']] });
    expect(named.send(viewHandle(0, 180, 3))[0].places?.[1]).toEqual(['B', 0, -3, 'fix']);
  });
  test('what cannot be drawn is refused in words', () => {
    const map = (props: string) => refusal(`<map label="x" ${props} />`);
    expect(map('')).toBe('map: there is nothing to draw. Give places, tracks, rings, arcs, rays, sectors or runways');
    expect(map('places={[["A",47.5,-122.3]]}')).toBe(
      'map places: a range cannot be below zero. A position is [bearing, range]: never latitude and longitude. Give bearing and range from a named place'
    );
    expect(map('places={[["A",0,0]]} rings={[["B",5]]}')).toBe(
      'map rings: "B" is not one of places: a position is [bearing, range] from the center, the name of a place, or [name, bearing, range] from that place'
    );
    expect(map('places={[["A",0,0]]} tracks={[["T",[["A",180,1],["turn","left",-1],["A",90,2]]]]}')).toBe(
      'map tracks: a turn is ["turn", "left" or "right", radius], between two positions'
    );
    expect(map('places={[["A",0,0]]} rings={[["A",1],["A",2],["A",3],["A",4],["A",5],["A",6],["A",7],["A",8],["A",9]]}')).toBe('map: at most 8 rings');
    expect(map('places={[["A",0,0]]} onMove={setN}')).toBe(
      'map onMove: there is no aircraft in places to move. Add ["You", bearing, range, "aircraft"], or name a place with move'
    );
    expect(map('places={[["A",0,0],["You",10,2,"aircraft"]]} move="Them" onMove={setN}')).toBe('map move: "Them" is not one of places');
    expect(map('places={[["A",0,0],["You",10,2,"aircraft"]]} onMove={5}')).toBe(
      'map onMove: expected a function, such as onMove={(bearing, range) => setAt([bearing, range])}'
    );
    expect(map('places={[["A",0,0]]} zoom={3}')).toBe('Invalid map prop zoom at line 4');
  });
});

describe('cells', () => {
  const state = 'const [at,setAt]=useState(3); const [heard,setHeard]=useState("none")';
  test('equal cells with their numbers, pointers and spans, and a cell a person presses', () => {
    const { first, send, refuses } = open(
      '<stack><cells label="Sorted" items={[2,5,8,12,16,23,38]} index pointers={[[0,"lo"],[6,"hi"],[at,"mid","signal"]]} spans={[[0,2,"left half","info"]]} mark={[at]} dim={[5,6]} onPress={(i,row,value)=>{setAt(i);setHeard(i+" "+row+" "+value)}} /><facts rows={[["Heard",heard]]} /></stack>',
      state
    );
    expect(first[1]).toEqual({
      tag: 'cells',
      depth: 1,
      label: 'Sorted',
      // One row without a name. Every cell is its text, as the page shows it.
      rows: [['', [['2'], ['5'], ['8'], ['12'], ['16'], ['23'], ['38']]]],
      // Numbered from 0.
      index: 0,
      // Each with its row first.
      pointers: [[0, 0, 'lo'], [0, 6, 'hi'], [0, 3, 'mid', 'signal']],
      spans: [[0, 0, 2, 'left half', 'info']],
      mark: [3],
      dim: [5, 6],
      press: true,
    });
    // The place of the cell, from 0. The answer gets it with its row and what it holds.
    let next = send(viewMark(1, 5));
    expect(next[1]).toMatchObject({ mark: [5], pointers: [[0, 0, 'lo'], [0, 6, 'hi'], [0, 5, 'mid', 'signal']] });
    expect(next[2].rows).toEqual([['Heard', '5 0 23']]);
    next = send(viewMark(1, 0));
    expect(next[1].mark).toEqual([0]);
    expect(next[2].rows).toEqual([['Heard', '0 0 2']]);
    // There are seven, and a cell is no bar of a chart.
    expect(refuses(viewMark(1, 7))).toBe(true);
    expect(refuses(viewChart(1, 1, 2))).toBe(true);
    expect(refuses(viewHandle(1, 2, 0))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('rows are counted through, and the answer gets the place in the row and the row', () => {
    const { first, send, refuses } = open(
      '<stack><cells label="Buckets" rows={[["0",["ant","bee"]],["1",[]],["2",["cat"]]]} mark={[[at[0],at[0],at[1]]]} pointers={[[at[0],"here","signal",at[1]]]} onPress={(i,row,value)=>{setAt([i,row]);setHeard(i+" "+row+" "+value)}} /><facts rows={[["Heard",heard]]} /></stack>',
      'const [at,setAt]=useState([0,0]); const [heard,setHeard]=useState("none")'
    );
    expect(first[1]).toEqual({
      tag: 'cells',
      depth: 1,
      label: 'Buckets',
      rows: [['0', [['ant'], ['bee']]], ['1', []], ['2', [['cat']]]],
      pointers: [[0, 0, 'here', 'signal']],
      // A mark is the place of its cell through all rows.
      mark: [0],
      press: true,
    });
    // The third cell is the first of the row named 2.
    let next = send(viewMark(1, 2));
    expect(next[1]).toMatchObject({ mark: [2], pointers: [[2, 0, 'here', 'signal']] });
    expect(next[2].rows).toEqual([['Heard', '0 2 cat']]);
    next = send(viewMark(1, 1));
    expect(next[1]).toMatchObject({ mark: [1], pointers: [[0, 1, 'here', 'signal']] });
    expect(next[2].rows).toEqual([['Heard', '1 0 bee']]);
    expect(refuses(viewMark(1, 3))).toBe(true);
  });
  test('a string is its characters: bits in groups, numbered from the right, with fields', () => {
    const { first, refuses } = open(
      '<cells label="0.15625" items="00111110001000000000000000000000" group={8} index="reverse" spans={[[0,0,"sign"],[1,8,"exponent","info"],[9,31,"fraction","good"]]} hatch={[[24,31]]} />'
    );
    expect(first[0]).toMatchObject({
      tag: 'cells',
      label: '0.15625',
      // The first cell is bit 31.
      index: 31,
      reverse: true,
      group: 8,
      spans: [[0, 0, 0, 'sign'], [0, 1, 8, 'exponent', 'info'], [0, 9, 31, 'fraction', 'good']],
      hatch: [24, 25, 26, 27, 28, 29, 30, 31],
    });
    expect(first[0].rows?.[0][1]).toHaveLength(32);
    expect((first[0].rows as [string, string[][]][])[0][1].map(([bit]) => bit).join('')).toBe('00111110001000000000000000000000');
    expect(first[0]).not.toHaveProperty('press');
    expect(refuses(viewMark(0, 3))).toBe(true);
  });
  test('without onPress it is only read, an empty handler is none, and disabled takes nothing', () => {
    for (const handler of ['', ' onPress={() => {}}']) {
      const { first, refuses } = open('<cells label="x" items={[1,2]}' + handler + ' />');
      expect(first[0]).toEqual({ tag: 'cells', depth: 0, label: 'x', rows: [['', [['1'], ['2']]]] });
      expect(refuses(viewMark(0, 1))).toBe(true);
    }
    const off = open('<cells label="x" items={[1,2]} onPress={setN} disabled />');
    expect(off.first[0]).toMatchObject({ press: true, disabled: true });
    expect(off.refuses(viewMark(0, 1))).toBe(true);
  });
  test('the names models reach for mean the same, and what does not fit is left out', () => {
    const { first, send } = open(
      '<stack><cells title="x" values={[1,[2,"warn","two"],null]} showIndex highlight={[1]} ranges={[[0,1,"w"]]} markers={[[2,"end"]]} circular columns={2} onChange={setN} /><facts rows={[["n",n]]} /></stack>'
    );
    expect(first[1]).toEqual({
      tag: 'cells',
      depth: 1,
      label: 'x',
      // What a cell holds, what is said under it, and its paint. null is an empty slot.
      rows: [['', [['1'], ['2', 'two', 'warn'], ['']]]],
      index: 0,
      columns: 2,
      ring: true,
      pointers: [[0, 2, 'end']],
      spans: [[0, 0, 1, 'w']],
      mark: [1],
      press: true,
    });
    expect(send(viewMark(1, 2))[2].rows).toEqual([['n', '2']]);
    // A cell can be written out, and a look can stand where its paint does.
    expect(open('<cells label="x" items={[{value:1,caption:"a",tone:"good"},{text:"2",state:"dim"},[3,"c"]]} />').first[0]).toMatchObject({
      rows: [['', [['1', 'a', 'good'], ['2'], ['3', 'c']]]],
      dim: [1],
    });
    // A mark or a pointer on no cell is left out, and a span is cut to its row.
    expect(open('<cells label="x" items={[1,2]} mark={[5]} pointers={[[9,"i"]]} spans={[[1,7,"w"]]} />').first[0]).toEqual({
      tag: 'cells',
      depth: 0,
      label: 'x',
      rows: [['', [['1'], ['2']]]],
      spans: [[0, 1, 1, 'w']],
    });
    // Nothing to show is an empty row, which says so.
    expect(open('<cells label="x" items={[]} />').first[0].rows).toEqual([['', []]]);
  });
  test('what cannot be shown is refused in words', () => {
    expect(refusal('<cells label="x" items={Array.from({length:300},(_,i)=>i)} />')).toBe(
      'cells: holds up to 128 cells, and this has 300. Show a part of them'
    );
    expect(refusal('<cells label="x" items={[1,2]} onPress={5} />')).toBe('cells: onPress must be a function');
    expect(refusal('<cells label="x" items={[1]} wrap />')).toBe('Invalid cells prop wrap at line 4');
    expect(refusal('<cells label="x" items={[1]} onClick={setN} />')).toBe('Invalid cells prop onClick at line 4');
  });
});

describe('compass', () => {
  const body =
    '<stack><compass label="Course and heading" needles={[[c,"Course"],[176,"Heading","signal","dash"]]} gap sectors={[[0,179,"Odd thousands + 500"],[180,359,"Even thousands + 500","info"]]} winds={[[240,18]]} strips={[[270,"27"]]} step={5} onChange={setC} /><facts rows={[["Course",c]]} /></stack>';
  test('bearings on a rose, and a needle a person turns a step at a time', () => {
    const { first, send, refuses } = open(body, 'const [c,setC]=useState(185)');
    expect(first[1]).toEqual({
      tag: 'compass',
      depth: 1,
      label: 'Course and heading',
      up: 0,
      // A name without a number gets its bearing.
      needles: [[185, 'Course 185°', 'ink', 'solid'], [176, 'Heading 176°', 'signal', 'dash']],
      gap: true,
      sectors: [[0, 179, 'Odd thousands + 500', ''], [180, 359, 'Even thousands + 500', 'info']],
      winds: [[240, '240° at 18 kt']],
      // Both ends of the runway.
      strips: [[270, '27', '09']],
      change: true,
      step: 5,
    });
    // The number of the step from north: two steps of 5 are 010.
    let next = send(viewMark(1, 2));
    expect(next[1].needles?.[0]).toEqual([10, 'Course 010°', 'ink', 'solid']);
    expect(next[2].rows).toEqual([['Course', '10']]);
    // The last step before north.
    next = send(viewMark(1, 71));
    expect(next[1].needles?.[0]).toEqual([355, 'Course 355°', 'ink', 'solid']);
    // North is 0 for the answer, and is written 360.
    next = send(viewMark(1, 0));
    expect(next[1].needles?.[0]).toEqual([0, 'Course 360°', 'ink', 'solid']);
    expect(next[2].rows).toEqual([['Course', '0']]);
    // A full turn is north, which is step 0, and a needle has no second direction.
    expect(refuses(viewMark(1, 72))).toBe(true);
    expect(refuses(viewHandle(1, 2, 0))).toBe(true);
    expect(refuses(viewChange(1, 10))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('without a step it turns by degrees', () => {
    const { first, send, refuses } = open(
      '<stack><compass label="x" needles={[[c,"Course"]]} onChange={setC} /><facts rows={[["Course",c]]} /></stack>',
      'const [c,setC]=useState(90)'
    );
    expect(first[1].step).toBe(1);
    expect(send(viewMark(1, 359))[2].rows).toEqual([['Course', '359']]);
    expect(refuses(viewMark(1, 360))).toBe(true);
  });
  test('without onChange it is only read, an empty handler is none, and disabled takes nothing', () => {
    for (const handler of ['', ' onChange={() => {}}']) {
      const { first, refuses } = open('<compass label="x" needles={[[10,"A"]]}' + handler + ' />');
      expect(first[0]).toEqual({ tag: 'compass', depth: 0, label: 'x', up: 0, needles: [[10, 'A 010°', 'ink', 'solid']] });
      expect(refuses(viewMark(0, 2))).toBe(true);
    }
    const off = open('<compass label="x" needles={[[10,"A"]]} onChange={setN} disabled />');
    expect(off.first[0]).toMatchObject({ change: true, step: 1, disabled: true });
    expect(off.refuses(viewMark(0, 2))).toBe(true);
  });
  test('the names models reach for mean the same, and what is left out is filled in', () => {
    const { first, send } = open(
      '<compass title="x" course={c} heading={80} between zones={[[0,179,"East"]]} wind={[240,18]} runway={[270,"27"]} headingUp onChange={setC} />',
      'const [c,setC]=useState(90)'
    );
    expect(first[0]).toEqual({
      tag: 'compass',
      depth: 0,
      label: 'x',
      // The first needle is at the top.
      up: 90,
      needles: [[90, 'Course 090°', 'ink', 'solid'], [80, 'Heading 080°', 'ink', 'solid']],
      gap: true,
      sectors: [[0, 179, 'East', '']],
      winds: [[240, '240° at 18 kt']],
      strips: [[270, '27', '09']],
      change: true,
      step: 1,
    });
    expect(send(viewMark(0, 10))[0]).toMatchObject({ up: 10, needles: [[10, 'Course 010°', 'ink', 'solid'], [80, 'Heading 080°', 'ink', 'solid']] });
    // A rose alone is a rose, a point of the compass is its bearing, and a runway named by its other end is turned round.
    expect(open('<compass />').first).toEqual([{ tag: 'compass', depth: 0, label: 'Compass', up: 0 }]);
    expect(open('<compass needles={[["north","A"]]} />').first[0]).toMatchObject({ label: 'A', needles: [[0, 'A 360°', 'ink', 'solid']] });
    expect(open('<compass strips={[[270,"09"]]} />').first[0].strips).toEqual([[90, '09', '27']]);
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<compass needles={[[1,"A"],[2,"A"],[3,"A"],[4,"A"],[5,"A"],[6,"A"],[7,"A"]]} />')).toBe(
      'compass needles: at most 6 needles fit on one rose, not 7'
    );
    expect(refusal('<compass sectors={[[90,"A"]]} />')).toBe('compass sectors: a sector is [from, to, label], such as [0, 179, "Eastbound"]');
    expect(refusal('<compass needles={[[1,"A"]]} onChange={5} />')).toBe(
      'compass onChange: expected a function, such as onChange={(degrees) => setCourse(degrees)}'
    );
    expect(refusal('<compass needles={[[1,"A"]]} size={3} />')).toBe('Invalid compass prop size at line 4');
  });
});

describe('vectors', () => {
  test('one arrow split along and across a bearing, with a head a person moves', () => {
    const { first, send, refuses } = open(
      '<stack><vectors label="Wind on runway 27" unit="kt" arrows={[["Wind",w[0],w[1],"signal","from"]]} resolve={270} names={["Headwind","Crosswind"]} step={10} lengthStep={1} onChange={(b,l)=>setW([b,l])} /><facts rows={[["Wind",w.join(" at ")]]} /></stack>',
      'const [w,setW]=useState([240,18])'
    );
    expect(first[1]).toEqual({
      tag: 'vectors',
      depth: 1,
      label: 'Wind on runway 27',
      unit: 'kt',
      // Its name gets its length. A wind is written by where it comes from.
      arrows: [['Wind from 240°, 18 kt', 240, 18, 'signal', 'from']],
      resolve: 270,
      // Worked out by the host, never by the answer.
      parts: ['Headwind 15.6 kt', 'Crosswind 9 kt from the left'],
      drag: true,
      step: 10,
      lengthStep: 1,
    });
    // The step round and the step out, as the handle of a plot travels.
    let next = send(viewHandle(1, 30, 25));
    expect(next[1]).toMatchObject({
      arrows: [['Wind from 300°, 25 kt', 300, 25, 'signal', 'from']],
      parts: ['Headwind 21.7 kt', 'Crosswind 12.5 kt from the right'],
    });
    expect(next[2].rows).toEqual([['Wind', '300 at 25']]);
    // North is 0 for the answer, whether it is sent as step 0 or as the full turn.
    next = send(viewHandle(1, 0, 1));
    expect(next[2].rows).toEqual([['Wind', '0 at 1']]);
    expect(send(viewHandle(1, 36, 5))[2].rows).toEqual([['Wind', '0 at 5']]);
    expect(send(viewHandle(1, 35, 9999))[2].rows).toEqual([['Wind', '350 at 9999']]);
    // An arrow keeps a length, a turn has no step past the full one, and nothing slides along it.
    expect(refuses(viewHandle(1, 3, 0))).toBe(true);
    expect(refuses(viewHandle(1, 37, 5))).toBe(true);
    expect(refuses(viewMark(1, 3))).toBe(true);
    expect(refuses(viewChange(1, 3))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('arrows tail to head with their sum, which the host works out', () => {
    const { first, refuses } = open(
      '<vectors label="Wind triangle" unit="kt" arrows={[["Heading and airspeed",75,120],["Wind",330,30,"signal","from"]]} sum="Track and groundspeed" angle />'
    );
    expect(first).toEqual([
      {
        tag: 'vectors',
        depth: 0,
        label: 'Wind triangle',
        unit: 'kt',
        arrows: [['Heading and airspeed 075°, 120 kt', 75, 120, 'ink', 'to'], ['Wind from 330°, 30 kt', 330, 30, 'signal', 'from']],
        sum: 'Track and groundspeed 088°, 131 kt',
        // Between the first arrow and the sum.
        angle: 13,
      },
    ]);
    expect(refuses(viewHandle(0, 3, 3))).toBe(true);
    // Without a compass: right and up, and the sum in words.
    expect(open('<vectors label="x" arrows={[["Lift",0,2400,"xy"],["Drag",-300,0,"xy"]]} north={false} sum="Net" />').first[0]).toEqual({
      tag: 'vectors',
      depth: 0,
      label: 'x',
      arrows: [['Lift 2,400', 0, 2400, 'ink', 'to'], ['Drag 300', 270, 300, 'ink', 'to']],
      sum: 'Net 2,419, 7° left of up',
      north: false,
    });
  });
  test('the steps of its length are the ones given, and a length in them comes back exactly', () => {
    const { first, send } = open(
      '<stack><vectors label="x" unit="lb" arrows={[["Lift",w[0],w[1]]]} north={false} step={15} lengthStep={50} onChange={(b,l)=>setW([b,l])} /><facts rows={[["w",w.join()]]} /></stack>',
      'const [w,setW]=useState([90,2400])'
    );
    expect(first[1]).toMatchObject({ drag: true, step: 15, lengthStep: 50, north: false });
    expect(send(viewHandle(1, 6, 50))[2].rows).toEqual([['w', '90,2500']]);
    expect(send(viewHandle(1, 23, 1))[2].rows).toEqual([['w', '345,50']]);
    expect(send(viewHandle(1, 24, 9999))[2].rows).toEqual([['w', '0,499950']]);
  });
  test('without onChange it is only read, an empty handler is none, and disabled takes nothing', () => {
    for (const handler of ['', ' onChange={() => {}}']) {
      const { first, refuses } = open('<vectors label="x" arrows={[["Wind",330,30]]}' + handler + ' />');
      expect(first[0]).toEqual({ tag: 'vectors', depth: 0, label: 'x', arrows: [['Wind 330°, 30', 330, 30, 'ink', 'to']] });
      expect(refuses(viewHandle(0, 10, 12))).toBe(true);
    }
    const off = open('<vectors label="x" arrows={[["Wind",330,30]]} onChange={setN} disabled />');
    expect(off.first[0]).toMatchObject({ drag: true, step: 1, lengthStep: 1, disabled: true });
    expect(off.refuses(viewHandle(0, 10, 12))).toBe(true);
  });
  test('the names models reach for mean the same', () => {
    const { first, send } = open(
      '<vectors title="x" units="kt" vectors={[["Wind",w[0],w[1]]]} along={270} components={["Head","Cross"]} onDrag={(b,l)=>setW([b,l])} />',
      'const [w,setW]=useState([330,30])'
    );
    expect(first[0]).toEqual({
      tag: 'vectors',
      depth: 0,
      label: 'x',
      unit: 'kt',
      arrows: [['Wind 330°, 30 kt', 330, 30, 'ink', 'to']],
      resolve: 270,
      parts: ['Head 15 kt', 'Cross 26 kt to the right'],
      drag: true,
      step: 1,
      lengthStep: 1,
    });
    expect(send(viewHandle(0, 270, 12))[0]).toMatchObject({ arrows: [['Wind 270°, 12 kt', 270, 12, 'ink', 'to']], parts: ['Head 12 kt', 'Cross 0 kt'] });
    // A point of the compass is its bearing.
    expect(open('<vectors label="x" arrows={[["Wind","west",3]]} />').first[0].arrows).toEqual([['Wind 270°, 3', 270, 3, 'ink', 'to']]);
  });
  test('what cannot be drawn is refused in words', () => {
    const vectors = (props: string) => refusal(`<vectors label="x" ${props} />`);
    expect(vectors('')).toBe('vectors arrows: there is nothing to draw. Write arrows={[[label, bearing, length]]}, such as [["Wind", 330, 30]]');
    expect(vectors('arrows={[["Wind"]]}')).toBe('vectors arrows: an arrow is [label, bearing, length], such as ["Wind", 330, 30]');
    expect(vectors('arrows={[["a",1,1],["a",1,1],["a",1,1],["a",1,1],["a",1,1],["a",1,1],["a",1,1]]}')).toBe(
      'vectors arrows: at most 6 arrows fit in one picture, not 7'
    );
    expect(vectors('arrows={[["Wind",270,3]]} onChange={5}')).toBe(
      'vectors onChange: expected a function, such as onChange={(bearing, length) => setWind([bearing, length])}'
    );
    expect(vectors('arrows={[["Wind",270,3]]} scale={2}')).toBe('Invalid vectors prop scale at line 4');
  });
});

describe('runway', () => {
  test('distances to scale along a runway, and an aircraft a person slides', () => {
    const { first, send, refuses } = open(
      '<stack><runway label="Takeoff on 08" name="08/26" length={5850} spans={[[0,1815,"Ground roll"],[0,2950,"Over 50 ft","info"]]} marks={[[2925,"Abort point"]]} remaining margin={0.15} thirds={[5,4,3]} holdShort={4000} stopway={300} clearway={600} mark={at} onMark={setAt} /><facts rows={[["At",at]]} /></stack>',
      'const [at,setAt]=useState(900)'
    );
    expect(first[1]).toEqual({
      tag: 'runway',
      depth: 1,
      label: 'Takeoff on 08',
      ends: ['08', '26'],
      length: 5850,
      unit: 'ft',
      spans: [[0, 1815, 'Ground roll', 'signal'], [0, 2950, 'Over 50 ft', 'info']],
      marks: [[2925, 'Abort point']],
      remaining: true,
      margin: 0.15,
      stopway: 300,
      clearway: 600,
      thirds: [5, 4, 3],
      holdShort: 4000,
      mark: 900,
      scrub: true,
      // Fifty feet on a runway measured in feet.
      step: 50,
    });
    // The number of the step: forty steps of 50 are 2,000 ft along.
    let next = send(viewMark(1, 40));
    expect(next[1].mark).toBe(2000);
    expect(next[2].rows).toEqual([['At', '2000']]);
    next = send(viewMark(1, 0));
    expect(next[2].rows).toEqual([['At', '0']]);
    // The last step is the end of the pavement, stopway and all.
    next = send(viewMark(1, 123));
    expect(next[1].mark).toBe(6150);
    expect(next[2].rows).toEqual([['At', '6150']]);
    expect(refuses(viewMark(1, 124))).toBe(true);
    expect(refuses(viewHandle(1, 4, 0))).toBe(true);
    expect(refuses(viewChange(1, 2000))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('distances from a displaced threshold: the answer counts from there, and so do the steps', () => {
    const { first, send, refuses } = open(
      '<stack><runway label="Landing 26" name="26" length={5850} displaced={430} from="threshold" spans={[[0,1000,"Air distance"],[1000,2300,"Ground roll","info"]]} mark={at} step={50} onMark={setAt} /><facts rows={[["At",at]]} /></stack>',
      'const [at,setAt]=useState(0)'
    );
    expect(first[1]).toEqual({
      tag: 'runway',
      depth: 1,
      label: 'Landing 26',
      ends: ['26', '08'],
      length: 5850,
      unit: 'ft',
      from: 'threshold',
      // The page gets every distance from the start of the pavement.
      spans: [[430, 1430, 'Air distance', 'signal'], [1430, 2730, 'Ground roll', 'info']],
      displaced: 430,
      mark: 430,
      scrub: true,
      step: 50,
    });
    // Step 9 is the threshold, the one after it 50 ft beyond, and step 1 is the first whole step before it.
    expect(send(viewMark(1, 10))).toMatchObject([{}, { mark: 480 }, { rows: [['At', '50']] }]);
    expect(send(viewMark(1, 9))).toMatchObject([{}, { mark: 430 }, { rows: [['At', '0']] }]);
    expect(send(viewMark(1, 1))).toMatchObject([{}, { mark: 30 }, { rows: [['At', '-400']] }]);
    // Both ends are steps too, however far from the one beside them.
    expect(send(viewMark(1, 0))).toMatchObject([{}, { mark: 0 }, { rows: [['At', '-430']] }]);
    expect(send(viewMark(1, 118))).toMatchObject([{}, { mark: 5850 }, { rows: [['At', '5420']] }]);
    expect(refuses(viewMark(1, 119))).toBe(true);
  });
  test('the end of the runway is its last step, however far from the one before', () => {
    const { first, send, refuses } = open(
      '<runway name="08" length={1000} unit="m" step={300} mark={at} onMark={setAt} />',
      'const [at,setAt]=useState(0)'
    );
    expect(first[0]).toEqual({ tag: 'runway', depth: 0, label: 'Runway 08', ends: ['08', '26'], length: 1000, unit: 'm', mark: 0, scrub: true, step: 300 });
    expect([3, 4].map((n) => send(viewMark(0, n))[0].mark)).toEqual([900, 1000]);
    expect(refuses(viewMark(0, 5))).toBe(true);
  });
  test('without onMark it is only read, an empty handler is none, and disabled takes nothing', () => {
    for (const handler of ['', ' onMark={() => {}}']) {
      const { first, refuses } = open('<runway name="08" length={5000} spans={[[0,1800,"Roll"]]} mark={900}' + handler + ' />');
      expect(first[0]).toEqual({
        tag: 'runway',
        depth: 0,
        label: 'Runway 08',
        ends: ['08', '26'],
        length: 5000,
        unit: 'ft',
        spans: [[0, 1800, 'Roll', 'signal']],
        mark: 900,
      });
      expect(refuses(viewMark(0, 4))).toBe(true);
    }
    const off = open('<runway name="08" length={5000} mark={n} onMark={setN} disabled />');
    expect(off.first[0]).toMatchObject({ scrub: true, step: 50, disabled: true });
    expect(off.refuses(viewMark(0, 4))).toBe(true);
  });
  test('the names models reach for mean the same, and what a runway does not show is left out', () => {
    const { first, send } = open(
      '<runway title="x" runway="08" tora={5000} units="ft" bars={[[0,1800,"Roll"]]} markers={[[2500,"Half"]]} rest buffer={0.15} threshold={300} at={n} onChange={setN} />'
    );
    expect(first[0]).toEqual({
      tag: 'runway',
      depth: 0,
      label: 'x',
      ends: ['08', '26'],
      length: 5000,
      unit: 'ft',
      spans: [[0, 1800, 'Roll', 'signal']],
      marks: [[2500, 'Half']],
      remaining: true,
      margin: 0.15,
      displaced: 300,
      mark: 0,
      scrub: true,
      step: 50,
    });
    expect(send(viewMark(0, 4))[0].mark).toBe(200);
    // Its heading and the wind are for a map: here they are read and left out. A number no runway has is no name.
    expect(open('<runway name="08" length={5000} heading={80} wind="24018KT" />').first).toEqual([
      { tag: 'runway', depth: 0, label: 'Runway 08', ends: ['08', '26'], length: 5000, unit: 'ft' },
    ]);
    expect(open('<runway name="41" length={5000} />').first).toEqual([{ tag: 'runway', depth: 0, label: 'Runway', length: 5000, unit: 'ft' }]);
    // A handler without a place starts the aircraft where distances do.
    expect(open('<runway name="08" length={5000} onMark={setN} />').first[0]).toMatchObject({ mark: 0, scrub: true, step: 50 });
  });
  test('what cannot be drawn is refused in words', () => {
    expect(refusal('<runway name="08" />')).toBe('runway length: expected the length of the runway in ft, like length={5850}');
    expect(refusal('<runway name="08" length={5000} spans={[["a","b"]]} />')).toBe(
      'runway spans[0]: expected [from, to, label], like spans={[[0, 1815, "Ground roll"]]}'
    );
    expect(refusal('<runway name="08" length={5000} displaced={6000} />')).toBe(
      'runway displaced: 6000 ft is not before the end of a runway of 5000 ft. Write how far the threshold lies from the near end'
    );
    expect(refusal('<runway name="08" length={5000} holdShort={[4000,"Rwy 13"]} />')).toBe(
      'runway holdShort: expected a distance in ft, like holdShort={4200}'
    );
    expect(refusal('<runway name="08" length={5000} onMark={5} />')).toBe(
      'runway onMark: expected a function that keeps where the aircraft is, like onMark={setAt}'
    );
    expect(refusal('<runway name="08" length={5000} surface="grass" />')).toBe('Invalid runway prop surface at line 4');
  });
});

describe('player', () => {
  test('the step of a walk through, which a person takes or lets play', () => {
    const { first, send, refuses } = open(
      '<stack><player label="Binary search" step={n} captions={["Start","Look at the middle","Go right","Found"]} play={800} loop onChange={setN} /><facts rows={[["Step",n]]} /></stack>'
    );
    expect(first[1]).toEqual({
      tag: 'player',
      depth: 1,
      label: 'Binary search',
      step: 0,
      // As many steps as there are texts.
      count: 4,
      captions: ['Start', 'Look at the middle', 'Go right', 'Found'],
      // Milliseconds a step. The clock is the page's: the answer has none.
      play: 800,
      loop: true,
      change: true,
    });
    // The step, from 0.
    let next = send(viewMark(1, 2));
    expect(next[1].step).toBe(2);
    expect(next[2].rows).toEqual([['Step', '2']]);
    next = send(viewMark(1, 3));
    expect(next[1].step).toBe(3);
    expect(send(viewMark(1, 0))[2].rows).toEqual([['Step', '0']]);
    // There are four, and a step is one number.
    expect(refuses(viewMark(1, 4))).toBe(true);
    expect(refuses(viewHandle(1, 1, 0))).toBe(true);
    expect(refuses(viewChange(1, 1))).toBe(true);
    expect(refuses(2)).toBe(true);
  });
  test('the answer keeps no clock for it, playing or not', () => {
    const guest = engine.open();
    try {
      const frame = compileAnswerUi(wrap('const [n,setN]=useState(0)', '<player step={n} count={12} play={500} loop onChange={setN} />'))
        .map((p) => guest.install(p))
        .at(-1);
      expect(itemsOf(frame?.nodes)[0]).toMatchObject({ tag: 'player', play: 500, loop: true });
      expect(guest.clocks()).toEqual([]);
      guest.input(frame?.revision ?? 0, 0, viewMark(0, 5));
      expect(guest.clocks()).toEqual([]);
    } finally {
      guest.dispose();
    }
  });
  test('disabled it takes nothing, and it is always something a person uses', () => {
    const off = open('<player step={n} count={5} onChange={setN} disabled />');
    expect(off.first[0]).toEqual({ tag: 'player', depth: 0, label: 'Step', step: 0, count: 5, change: true, disabled: true });
    expect(off.refuses(viewMark(0, 3))).toBe(true);
    // One that could not be stepped has no use: the answer is told to keep the step.
    for (const handler of ['', ' onChange={() => {}}', ' onChange={5}'])
      expect(refusal('<player step={n} count={5}' + handler + ' />')).toBe(
        'player onChange: expected a function that keeps the step, like onChange={setStep}'
      );
  });
  test('the names models reach for mean the same, and what is left out is filled in', () => {
    const { first, send } = open('<player title="x" value={n} total={5} texts={["a","b"]} autoplay interval={500} repeat onStep={setN} />');
    expect(first[0]).toEqual({
      tag: 'player',
      depth: 0,
      label: 'x',
      step: 0,
      count: 5,
      // One text for each step.
      captions: ['a', 'b', '', '', ''],
      play: 500,
      loop: true,
      change: true,
    });
    expect(send(viewMark(0, 3))[0].step).toBe(3);
    expect(open('<player mark={n} steps={5} onMark={setN} />').send(viewMark(0, 4))[0]).toEqual({ tag: 'player', depth: 0, label: 'Step', step: 4, count: 5, change: true });
    // steps as a list is what the steps say, and one text is what the current step says.
    expect(open('<player step={n} steps={["a","b","c"]} onChange={setN} />').first[0]).toMatchObject({ count: 3, captions: ['a', 'b', 'c'] });
    expect(open('<player step={1} count={3} caption="Now" onChange={setN} />').first[0]).toMatchObject({ step: 1, captions: ['', 'Now', ''] });
    // A step outside is the nearest, autoplay alone is a step a second, a small number is seconds, and no pace is too fast to follow.
    expect(open('<player step={9} count={5} onChange={setN} />').first[0].step).toBe(4);
    expect(open('<player step={n} count={5} autoplay onChange={setN} />').first[0].play).toBe(1000);
    expect(open('<player step={n} count={3} interval={2} onChange={setN} />').first[0].play).toBe(2000);
    expect(open('<player step={n} count={5} play={40} onChange={setN} />').first[0].play).toBe(300);
  });
  test('what cannot be stepped through is refused in words', () => {
    expect(refusal('<player step={n} onChange={setN} />')).toBe(
      'player count: expected the number of steps, like count={7}, or captions with one text for each step'
    );
    expect(refusal('<player step={n} count={5000} onChange={setN} />')).toBe('player count: 5000 steps are too many to step through. Walk 200 or fewer');
    expect(refusal('<player step={n} count={5} onChange={setN} controls />')).toBe('Invalid player prop controls at line 4');
  });
});

describe('numeric scales and line notes', () => {
  test('keeps each tenth distinct on an axis with a large origin', () => {
    const d = open(
      '<numberline min={100000000000} max={100000000001} step={0.1} mark={n} onMark={setN} />',
      'const [n,setN]=useState(100000000000)'
    );
    for (let i = 0; i <= 10; i++)
      expect(d.send(viewMark(0, i))[0].mark).toBe(100000000000 + i / 10);
    const zero = open('<numberline min={-0.3} max={0.3} step={0.1} mark={n} onMark={setN} />');
    expect(zero.send(viewMark(0, 3))[0].mark).toBe(0);
    expect(zero.send(viewMark(0, 4))[0].mark).toBe(0.1);
  });
  test('a short decimal axis has a single stop at its upper end', () => {
    const d = open(
      '<numberline min={100000000000} max={100000000000.1} step={0.01} mark={n} onMark={setN} />',
      'const [n,setN]=useState(100000000000)'
    );
    expect(d.send(viewMark(0, 10))[0].mark).toBe(100000000000.1);
    expect(d.refuses(viewMark(0, 11))).toBe(true);
    expect(d.send(viewMark(0, 9))[0].mark).toBeLessThan(100000000000.1);
  });
  test('keeps a sum past one whole on the scale without clamping its value', () => {
    const d = open('<numberline min={0} max={6} unit="parts" ticks={[[6,"Whole"]]} mark={n} step={1} onMark={setN} />',
      'const [n,setN]=useState(7)');
    expect(d.first[0]).toMatchObject({ min: 0, max: 7, mark: 7, ticks: [[6, 'Whole']] });
    expect(d.send(viewMark(0, 5))[0]).toMatchObject({ min: 0, max: 6, mark: 5 });
  });
  test('maps a step index to the signed axis, including a short last step', () => {
    const d = open('<numberline min={-1} max={1.1} step={0.25} ticks={[[0,"Origin"]]} interval={[-1,0,"(]"]} mark={n} onMark={setN} />');
    expect(d.first[0]).toMatchObject({ tag: 'numberline', mark: 0, scrub: true, interval: [-1, 0, '(]'] });
    expect(d.send(viewMark(0, 1))[0].mark).toBe(-0.75);
    expect(d.send(viewMark(0, 9))[0].mark).toBe(1.1);
    expect(d.refuses(viewMark(0, 10))).toBe(true);
    expect(d.refuses(viewChart(0, 1, 0))).toBe(true);
    expect(open('<numberline min={0} max={1} mark={0.5} />').refuses(viewMark(0, 0))).toBe(true);
  });
  test('a labelled scale can cross a trillion and back as another control moves', () => {
    const d = open(`<row>
      <input type="range" label="Scale" min={0} max={2} value={n} onChange={setN} />
      <numberline min={-5e11} max={5e11 * (n + 1)} unit="m"
        ticks={[[2e11, "Start"]]} interval={[-2e11, 1e11, "(]"]} mark={3e11} />
    </row>`);
    const axis = d.first.find((item) => item.tag === 'numberline');
    expect(axis).toMatchObject({ unit: 'm', max: 5e11 });
    expect(d.send(viewChange(1, 2)).find((item) => item.tag === 'numberline')).toMatchObject({
      min: -0.5, max: 1.5, unit: '×10¹² m',
      ticks: [[0.2, 'Start']], interval: [-0.2, 0.1, '(]'], mark: 0.3,
    });
    expect(d.send(viewChange(1, 0)).find((item) => item.tag === 'numberline')).toEqual(axis);
    expect(sound({ ...axis, max: 1.5e12 })).toBe(false);
  });
  test('number lines explain when a position needs a larger unit', () => {
    const axis = open('<numberline min={-1e12} max={1e12} />');
    expect(axis.first[0]).toMatchObject({ min: -1e12, max: 1e12 });
    for (const fields of [
      'min={-1e13} max={10}',
      'min={0} max={1} ticks={[[1e13,"Far"]]}',
      'min={0} max={1} interval={[-1e13,0]}',
      'min={0} max={1} mark={1e13}',
      'min={0} max={1e13} unit="m" mark={n} step={1e12} onMark={setN}',
      'min={0} max={1e13} unit="m" ticks={[[5e-324, "Near zero"]]}',
      'min={0} max={1e13} unit="kilometres per second"',
      'min={0} max={1e25} unit="m"',
    ]) {
      expect(refusal('<numberline ' + fields + ' />')).toContain('numberline: rescale positions');
    }
  });

  test('changing the number of fraction rows preserves equal wholes up to the row limit', () => {
    const body = '<box><input type="range" label="Shares" min={1} max={24} value={n} onChange={setN}/>' +
      '<strip fractions={Array.from({length:n},(_,i)=>["",i+1,n])}/></box>';
    const { first, send } = open(body, 'const [n,setN]=useState(6)');
    expect(first[2].fractions).toHaveLength(6);
    for (const n of [7, 24, 1, 6]) {
      const rows = send(viewChange(1, n))[2].fractions;
      expect(rows).toHaveLength(n);
      expect(rows?.at(-1)).toEqual(['', n, n]);
    }
    expect(refusal('<strip fractions={Array.from({length:25},()=>["",1,2])}/>')).toContain('strip');
    expect(sound({ tag: 'strip', depth: 0, fractions: Array(25).fill(['', 1, 2]) })).toBe(false);
  });

  test('accepts common names, refuses impossible scales, fractions and corrupt frames', () => {
    expect(open('<numberline min={0} max={1} points={[[0.5,"1/2"]]} value={n} onChange={setN} />').first[0])
      .toMatchObject({ ticks: [[0.5, '1/2']], scrub: true });
    expect(open('<strip numerator={7} denominator={6} />').first[0].fractions).toEqual([['', 7, 6]]);
    expect(open('<strip fractions={[["A",75,100],["B",15,30]]} />').first[0].fractions).toEqual([['A',75,100],['B',15,30]]);
    expect(refusal('<strip numerator={1} denominator={0} />')).toMatch(/strip/);
    expect(refusal('<numberline min={2} max={2} />')).toMatch(/numberline/);
    expect(refusal('<numberline min={0} max={1} interval={[1,0]} />')).toMatch(/numberline/);
    const axis = { tag: 'numberline', label: 'Position', depth: 0, min: -1, max: 1 };
    const strip = { tag: 'strip', depth: 0, fractions: [['A', 7, 6]] };
    expect(sound(axis)).toBe(true);
    expect(sound(strip)).toBe(true);
    expect(sound({ ...axis, ticks: [[3, 'outside']] })).toBe(false);
    expect(sound({ ...axis, interval: [-1, 0, 'xx'] })).toBe(false);
    expect(sound({ ...axis, scrub: true, mark: 0, step: 1e-10 })).toBe(false);
    expect(sound({ ...axis, scrub: true })).toBe(false);
    expect(sound({ ...strip, fractions: [['A', 5, 1]] })).toBe(false);
    expect(sound({ ...strip, fractions: [['A', 1, -2]] })).toBe(false);
    expect(sound({ tag: 'code', depth: 0, lines: ['x'], notes: [[2, 'missing']] })).toBe(false);
  });
  test('the guest and host bound large strip denominators and still require whole pieces', () => {
    const limits = [['Small', 1, 10000], ['Full', 40000, 10000]];
    expect(open('<strip fractions={' + JSON.stringify(limits) + '} />').first[0].fractions).toEqual(limits);
    for (const [n, d] of [[1, 10001], [401, 100], [40001, 10000], [1.5, 101], [1, 101.5]]) {
      const fractions = [['A', n, d]];
      expect(refusal('<strip fractions={' + JSON.stringify(fractions) + '} />')).toContain('strip');
      expect(sound({ tag: 'strip', depth: 0, fractions })).toBe(false);
    }
  });
});

describe('all figures', () => {
  test('each stands where a box, a row or a disclosure puts it, and never in a drawing', () => {
    for (const [tag, props] of [
      ['code', 'value="a"'],
      ['tokens', 'parts={[["a", "b"]]}'],
      ['plot', 'label="a" dots={[["a", 1, 1]]}'],
      ['graph', 'nodes={["A"]}'],
      ['sequence', 'messages={[["A", "B", "x"]]}'],
      ['meter', 'value={1}'],
      ['timeline', 'spans={[["a", 1, 2]]}'],
      ['formula', 'value="a = b"'],
      ['steps', 'items={["a"]}'],
      ['map', 'places={[["A", 0, 0]]}'],
      ['cells', 'items={[1]}'],
      ['compass', 'needles={[[90, "A"]]}'],
      ['vectors', 'arrows={[["A", 90, 1]]}'],
      ['runway', 'length={5000}'],
      ['player', 'count={3} onChange={setN}'],
      ['numberline', 'min={0} max={5}'],
      ['strip', 'fractions={[["Half",1,2]]}'],
      ['lineage', 'records={[["A",12],["B",8]]} matches={[["A","red"],["A","blue"],["B","red"]]}'],
      ['equation', 'original="2(x+3)=10" attempt="2x+3=10"'],
      ['traces', 'before="a@1" after="b@1"'],
      ['edits', 'original="Hello world" changes={[["Hello","Hi"]]}'],
      ['regions', 'before="old@1" after="new@1" boxes={[["Save",10,20,30,40]]}'],
      ['slice', 'offset={1.5}'],
      ['solid', 'vertices={[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]}'],
      ['frames', 'calls={[["main",1,[]]]}'],
      ['unicode', 'original="hi"'],
      ['motion', 'mode="velocity" points={[[0,6],[4,-2]]}'],
      ['counterexample', 'limit={2} length={3}'],
      ['balance', 'total={90} terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,3]]}'],
      ['distribution', 'label="A" values={[1,3,4]}'],
    ]) {
      expect(partTags).toContain(tag);
      const inside = open(`<details label="More" open><box><row><${tag} ${props} /></row></box></details>`).first;
      expect(inside.map((p) => [p.tag, p.depth])).toEqual([['details', 0], ['box', 1], ['row', 2], [tag, 3]]);
      expect(refusal(`<svg width={100} height={100} label="a"><${tag} ${props} /></svg>`)).toBe(`${tag} cannot be inside a drawing: put it beside the svg`);
      expect(refusal(`<svg width={100} height={100} label="a"><g><${tag} ${props} /></g></svg>`)).toBe(`${tag} cannot be inside a drawing: put it beside the svg`);
      // What stands between its tags is its own text, or nothing: never other items.
      if (tag !== 'code' && tag !== 'formula')
        expect(open(`<${tag} ${props}><text>inside</text></${tag}>`).first.map((p) => p.tag)).toEqual([tag]);
    }
    expect(partTags).toHaveLength(30);
  });
  test('a box that is one button holds none that a person uses, nor one that scrolls', () => {
    // The box is then a card around it, as with any control of its own.
    const card = open('<box onPress={() => setN(1)}><tokens parts={[["a", "b"]]} mark={n} onMark={setN} /></box>');
    expect(card.first.map((p) => [p.tag, p.press, p.scrub])).toEqual([['box', undefined, undefined], ['tokens', undefined, true]]);
    expect(card.refuses(1)).toBe(true);
    expect(card.send(viewMark(1, 0))[1].mark).toBe(0);
    for (const inside of ['<code value="a" />', '<formula value="a = b" />', '<graph nodes={["A"]} />', '<sequence messages={[["A", "B", "x"]]} />', '<plot dots={[["a", 1, 1]]} />'])
      expect(open(`<box onPress={() => setN(1)}>${inside}</box>`).first[0]).not.toHaveProperty('press');
    // What is only read and stays in its place is words, and may be in a button.
    const button = open('<box onPress={() => setN(n + 1)}><meter value={n} /><steps items={["a"]} /><timeline spans={[["a", 1, 2]]} /><tokens parts={[["a", "b"]]} /></box>');
    expect(button.first.map((p) => p.tag)).toEqual(['box', 'meter', 'steps', 'timeline', 'tokens']);
    expect(button.first[0].press).toBe(true);
    expect(button.send(1)[1].value).toBe(1);
    // One that a person moves, presses or steps makes the box a card around it too.
    for (const inside of [
      '<map places={[["A", 0, 0], ["You", 10, 2, "aircraft"]]} onMove={(b, r) => setN(r)} />',
      '<cells items={[1, 2]} onPress={setN} />',
      '<compass needles={[[n, "A"]]} onChange={setN} />',
      '<vectors arrows={[["A", 90, n + 1]]} onChange={(b, l) => setN(l)} />',
      '<runway length={5000} mark={n} onMark={setN} />',
      '<player step={n} count={5} onChange={setN} />',
    ]) {
      const used = open(`<box onPress={() => setN(1)}>${inside}</box>`);
      expect(used.first[0]).not.toHaveProperty('press');
      expect(used.refuses(1)).toBe(true);
    }
    const player = open('<box onPress={() => setN(1)}><player step={n} count={5} onChange={setN} /></box>');
    expect(player.send(viewMark(1, 3))[1].step).toBe(3);
    // Read only, each is a picture with its words, and none scrolls in a box of its own.
    const pictures = open(
      '<box onPress={() => setN(n + 1)}><map places={[["A", 0, 0]]} /><cells items={[n]} /><compass needles={[[90, "A"]]} /><vectors arrows={[["A", 90, 1]]} /><runway length={5000} /></box>'
    );
    expect(pictures.first.map((p) => p.tag)).toEqual(['box', 'map', 'cells', 'compass', 'vectors', 'runway']);
    expect(pictures.first[0].press).toBe(true);
    expect(pictures.send(1)[2].rows).toEqual([['', [['1']]]]);
    // The host holds a frame to the same.
    const box = { tag: 'box', depth: 0, press: true, label: 'a' };
    const row = { tag: 'cells', depth: 1, label: 'a', rows: [['', [['1'], ['2']]]] };
    expect(sound(box, row)).toBe(true);
    expect(sound(box, { ...row, press: true })).toBe(false);
    expect(sound(box, { tag: 'player', depth: 1, label: 'Step', step: 0, count: 3, change: true })).toBe(false);
    expect(sound(box, { tag: 'compass', depth: 1, label: 'a', up: 0, needles: [[10, 'A 010°', 'ink', 'solid']], change: true, step: 1 })).toBe(false);
    expect(sound(box, { tag: 'meter', depth: 1, label: 'a', kind: 'bar', min: 0, max: 10, value: 3 })).toBe(true);
    expect(sound(box, { tag: 'code', depth: 1, lines: ['a'] })).toBe(false);
    expect(sound(box, { tag: 'tokens', depth: 1, parts: [['a', 'b']], mark: 0, scrub: true })).toBe(false);
  });
  test('the host takes a field only on the tags that have it', () => {
    const meter = { tag: 'meter', depth: 0, label: 'a', kind: 'bar', min: 0, max: 10, value: 3 };
    const code = { tag: 'code', depth: 0, lines: ['a'] };
    expect(sound(meter)).toBe(true);
    expect(sound(code)).toBe(true);
    // The fields of one are not those of another, nor of an older tag.
    expect(sound({ ...meter, lines: ['a'] })).toBe(false);
    expect(sound({ ...meter, text: 'a' })).toBe(false);
    expect(sound({ ...code, value: 3 })).toBe(false);
    expect(sound({ ...code, scrub: true })).toBe(false);
    expect(sound({ tag: 'text', depth: 0, text: 'a', lines: ['a'] })).toBe(false);
    expect(sound({ tag: 'chart', depth: 0, kind: 'stack', label: 'a', labels: ['a'], series: [['', [1]]] })).toBe(false);
    expect(sound({ tag: 'table', depth: 0, rows: [['a']], marks: [[0, 'a']] })).toBe(false);
    // The same name holds what its tag says: line numbers here, one place there.
    expect(sound({ ...code, mark: [1] })).toBe(true);
    expect(sound({ ...code, mark: 1 })).toBe(false);
    expect(sound({ tag: 'formula', depth: 0, lines: ['a = b'], mark: 0 })).toBe(true);
    expect(sound({ tag: 'formula', depth: 0, lines: ['a = b'], mark: [1] })).toBe(false);
    // And what the shape cannot say is checked as well.
    expect(sound({ ...code, mark: [2] })).toBe(false);
    expect(sound({ ...meter, max: -1 })).toBe(false);
    expect(sound({ tag: 'tokens', depth: 0, parts: [['a', 'b']], mark: 3 })).toBe(false);
    expect(sound({ tag: 'steps', depth: 0, items: [['a', '']], change: true })).toBe(false);
    expect(sound({ tag: 'graph', depth: 0, nodes: [['A', '']], edges: [[0, 1, '']] })).toBe(false);
    expect(sound({ tag: 'sequence', depth: 0, actors: ['A'], messages: [[0, 1, 'x', '']] })).toBe(false);
    expect(sound({ tag: 'timeline', depth: 0, label: 'a', min: 0, max: 1, spans: [['a', 0, 2, 'ink']] })).toBe(false);
    expect(sound({ tag: 'plot', depth: 0, label: 'a', lines: [['a', [[0, 1]]]], xMin: 1, xMax: 0, yMin: 0, yMax: 1 })).toBe(false);
    // The six that came later hold their own fields as strictly.
    const map = { tag: 'map', depth: 0, label: 'a', places: [['A', 0, 0, 'airport'], ['You', 1, 2, 'aircraft']] };
    const cells = { tag: 'cells', depth: 0, label: 'a', rows: [['', [['1'], ['2']]]] };
    const compass = { tag: 'compass', depth: 0, label: 'a', up: 0, needles: [[10, 'A 010°', 'ink', 'solid']] };
    const vectors = { tag: 'vectors', depth: 0, label: 'a', arrows: [['Wind 30', 330, 30, 'ink', 'to']] };
    const runway = { tag: 'runway', depth: 0, label: 'a', length: 5000, unit: 'ft' };
    const player = { tag: 'player', depth: 0, label: 'Step', step: 0, count: 3, change: true };
    for (const item of [map, cells, compass, vectors, runway, player]) expect(sound(item), item.tag).toBe(true);
    expect(sound({ ...map, needles: compass.needles })).toBe(false);
    expect(sound({ ...compass, arrows: vectors.arrows })).toBe(false);
    expect(sound({ ...vectors, places: map.places })).toBe(false);
    expect(sound({ ...runway, rows: cells.rows })).toBe(false);
    expect(sound({ ...cells, count: 3 })).toBe(false);
    expect(sound({ ...player, lines: ['a'] })).toBe(false);
    // What a person does to each travels in steps, so each says its steps or takes nothing.
    expect(sound({ ...map, move: 1, step: 0.5, drag: true })).toBe(true);
    expect(sound({ ...map, drag: true })).toBe(false);
    expect(sound({ ...map, move: 2, step: 0.5, drag: true })).toBe(false);
    expect(sound({ ...compass, change: true, step: 5 })).toBe(true);
    expect(sound({ ...compass, change: true })).toBe(false);
    expect(sound({ ...compass, step: 5 })).toBe(false);
    expect(sound({ ...vectors, drag: true, step: 10, lengthStep: 1 })).toBe(true);
    expect(sound({ ...vectors, drag: true, step: 10 })).toBe(false);
    expect(sound({ ...vectors, lengthStep: 1 })).toBe(false);
    expect(sound({ ...runway, mark: 900, scrub: true, step: 50 })).toBe(true);
    expect(sound({ ...runway, scrub: true, step: 50 })).toBe(false);
    expect(sound({ ...runway, mark: 900, scrub: true })).toBe(false);
    expect(sound({ ...cells, press: true })).toBe(true);
    expect(sound({ ...cells, rows: [['', []]], press: true })).toBe(false);
    // A player without a handler is none, and the same names hold what their tag says.
    expect(sound({ ...player, change: undefined })).toBe(false);
    expect(sound({ ...player, step: 3 })).toBe(false);
    expect(sound({ ...cells, mark: [1] })).toBe(true);
    expect(sound({ ...cells, mark: 1 })).toBe(false);
    expect(sound({ ...cells, mark: [2] })).toBe(false);
    expect(sound({ ...runway, mark: [1] })).toBe(false);
    expect(sound({ ...runway, from: 'threshold', displaced: 300 })).toBe(true);
    expect(sound({ ...runway, from: 300 })).toBe(false);
    expect(sound({ ...compass, sectors: [[0, 179, 'East', '']] })).toBe(true);
    expect(sound({ ...map, sectors: [[0, 179, 'East', '']] })).toBe(false);
    expect(sound({ ...compass, gap: true })).toBe(false);
    expect(sound({ ...vectors, resolve: 270 })).toBe(false);
    // None of them holds anything, and none is in a drawing.
    expect(sound(meter, { tag: 'text', depth: 1, text: 'a' })).toBe(false);
    expect(sound({ tag: 'stack', depth: 0 }, { ...meter, depth: 1 }, { tag: 'text', depth: 1, text: 'a' })).toBe(true);
    expect(sound({ tag: 'svg', depth: 0, width: 10, height: 10, label: 'a' }, { ...meter, depth: 1 })).toBe(false);
  });
  test('everything together is one view, far from the most items a view holds', () => {
    const { first, send } = open(
      `<stack>
<note tone="info" label="Briefing">Wind is the story today.</note>
<row><badge tone="warn">Gusty</badge><metric label="Category" value="VFR" tone="good" /></row>
<tokens label="METAR" parts={[["KBFI", "Station"], [" ", ""], ["18012G22KT", "Wind", "warn"]]} mark={part} onMark={setPart} />
<box>
  <meter label="Crosswind" value={11.6} max={25} unit="kt" zones={[[12, "good"], [15, "warn"], [25, "bad"]]} />
  <meter label="Fuel" unit="gal" max={53} parts={[["Trip", 24], ["Reserve", 6.4, "warn"]]} />
</box>
<row>
  <plot label="Stall speed" x="Bank" y="kt" lines={[["Vs", [[0, 48], [30, 52], [60, 68]]]]} mark={bank} step={5} onMark={setBank} />
  <plot label="Envelope" areas={[["Normal", [[35, 1500], [41, 2550], [47, 2550], [47, 1500]]]]} handle={cg} onDrag={(x, y) => setCg([x, y])} />
</row>
<timeline label="TAF" spans={[["VFR", "12:00", "18:00", "good"], ["IFR", "18:00", "23:00", "bad"]]} mark={at} onMark={setAt} />
<details label="How it is worked out" open>
  <formula label="Load factor" lines={["n = 1 / cos(bank)", "V_turn = V_s * sqrt(n)"]} mark={1} />
  <code language="js" mark={2}>{\`const n = 1 / Math.cos(bank);\nconst v = vs * Math.sqrt(n);\`}</code>
  <sequence actors={["Pilot", "Tower"]} messages={[["Pilot", "Tower", "Request"], ["Tower", "Pilot", "Cleared", "reply"]]} mark={said} onMark={setSaid} />
  <graph label="Flow" nodes={["Plan", "Brief", "Fly"]} edges={[[0, 1], [1, 2]]} mark={node} onPress={setNode} />
</details>
<steps label="Before takeoff" items={["Flaps", "Trim", "Lights"]} checked={done} onChange={(i, on, list) => setDone(list)} />
<facts rows={[["Bank", bank], ["Step", said]]} />
<map label="Pattern" unit="NM" places={[["KBFI", 0, 0], ["You", pos[0], pos[1], "aircraft"]]} rings={[["KBFI", 5]]} step={0.5} onMove={(b, r) => setPos([b, r])} />
<cells label="Legs" items={["Out", "Back", "Hold"]} mark={[leg]} onPress={setLeg} />
<compass label="Course" needles={[[course, "Course"]]} step={5} onChange={setCourse} />
<vectors label="Wind" unit="kt" arrows={[["Wind", wind[0], wind[1], "signal", "from"]]} resolve={140} step={10} lengthStep={1} onChange={(b, l) => setWind([b, l])} />
<runway label="Takeoff" name="14R" length={10000} spans={[[0, 1800, "Ground roll"]]} mark={roll} onMark={setRoll} />
<player label="Leg" step={leg} count={3} onChange={setLeg} />
<numberline min={0} max={2} mark={leg} />
<strip fractions={[["Done",leg,3]]} />
<lineage records={[["A",12],["B",8]]} matches={[["A","red"],["A","blue"],["B","red"]]} />
<equation original="2(x+3)=10" attempt="2x+3=10" />
<traces before="a@1" after="b@1" />
<edits original="Hello world" changes={[["Hello","Hi"]]} />
<regions before="old@1" after="new@1" boxes={[["Save",10,20,30,40]]} />
<slice offset={1.5} />
<solid vertices={[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]} />
<frames calls={[["main",1,[]],["loop",2,[["part",part]]]]} mark={said} onMark={setSaid} />
<unicode original="café" />
<motion mode="velocity" points={[[0,6],[4,-2]]} />
<counterexample limit={2} length={3} />
<balance total={90} terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,3]]} />
<distribution label="Distance" values={[5,10,10,20]} width={5} />
<facts rows={[["Course", course], ["Leg", leg], ["Range", pos[1]], ["Wind", wind.join(" at ")], ["Roll", roll]]} />
<choice label="Runway" options={["14R", "32L"]} value={runway} onChange={setRunway} />
<input type="range" label="Gust" min={0} max={40} value={gust} onChange={setGust} />
<table columns={["Leg", "Fuel"]} rows={[["Out", 12], ["Back", 12]]} />
<chart kind="bar" label="Burn" labels={["Out", "Back"]} values={[12, 12]} />
<button onPress={() => setBank(0)}>Level</button>
</stack>`,
      `const [part,setPart]=useState(2); const [bank,setBank]=useState(30); const [cg,setCg]=useState([41, 2000]); const [at,setAt]=useState(900)
const [said,setSaid]=useState(0); const [node,setNode]=useState(0); const [done,setDone]=useState([false, false, false])
const [runway,setRunway]=useState("14R"); const [gust,setGust]=useState(22)
const [pos,setPos]=useState([225,8]); const [leg,setLeg]=useState(1); const [course,setCourse]=useState(185)
const [wind,setWind]=useState([240,18]); const [roll,setRoll]=useState(900)`
    );
    const tags = first.map((p) => p.tag);
    for (const tag of partTags) expect(tags).toContain(tag);
    // Each of them is one item, whatever it holds, so a view of 128 has room for many.
    expect(first).toHaveLength(47);
    expect(view.safeParse({ type: 'view', items: first }).success).toBe(true);
    const at = (tag: string, nth = 0) => first.flatMap((p, i) => (p.tag === tag ? [i] : []))[nth];
    // Every one that takes input takes it at its own place among the others.
    expect(send(viewMark(at('tokens'), 0))[at('tokens')].mark).toBe(0);
    expect(send(viewMark(at('plot'), 12))[at('plot')].mark).toBe(60);
    expect(send(viewHandle(at('plot', 1), 0, 0))[at('plot', 1)].handle).toEqual(first[at('plot', 1)].grid?.filter((_, i) => i % 3 === 0));
    expect(send(viewMark(at('timeline'), 6))[at('timeline')].mark).toBe(750);
    expect(send(viewMark(at('sequence'), 1))[at('sequence')].mark).toBe(1);
    expect(send(viewMark(at('frames'), 1))[at('frames')].mark).toBe(1);
    expect(send(viewMark(at('graph'), 2))[at('graph')].marked).toEqual([2]);
    const after = send(viewChart(at('steps'), 1, 1));
    expect(after[at('steps')].done).toEqual([false, true, false]);
    // And what the others show follows: the facts read the bank and the step.
    expect(after[at('facts')].rows).toEqual([['Bank', '60'], ['Step', '1']]);
    // The six that came later, each in the code of what it is: a place two ways, a cell, a step.
    expect(send(viewHandle(at('map'), 90, 10))[at('map')].places?.[1]).toEqual(['You', 5, 0, 'aircraft']);
    expect(send(viewMark(at('cells'), 2))[at('cells')].mark).toEqual([2]);
    expect(send(viewMark(at('compass'), 2))[at('compass')].needles?.[0][0]).toBe(10);
    expect(send(viewHandle(at('vectors'), 30, 25))[at('vectors')].arrows?.[0]).toEqual(['Wind from 300°, 25 kt', 300, 25, 'signal', 'from']);
    expect(send(viewMark(at('runway'), 40))[at('runway')].mark).toBe(2000);
    const stepped = send(viewMark(at('player'), 0));
    // The player and the cells show the same step, as the answer wrote them.
    expect([stepped[at('player')].step, stepped[at('cells')].mark]).toEqual([0, [0]]);
    expect(stepped[at('facts', 1)].rows).toEqual([['Course', '10'], ['Leg', '0'], ['Range', '5'], ['Wind', '300 at 25'], ['Roll', '2000']]);
    // What one takes another does not: the code of a handle is none for a needle.
    expect(() => send(viewHandle(at('compass'), 2, 0))).toThrow('The host does not take this input');
    expect(() => send(viewMark(at('map'), 2))).toThrow('The host does not take this input');
    // The older controls beside them are what they were.
    expect(send(viewChange(at('choice'), 1))[at('choice')].value).toBe(1);
    expect(send(at('button') + 1)[at('plot')].mark).toBe(0);
  });
  test('a view of them is too large at more than 512 items, as any other', () => {
    const many = (count: number) =>
      '<stack>' + Array.from({ length: count }, (_, i) => `<meter label="m${i}" value={${i}} />`).join('\n') + '</stack>';
    // The stack and 511 meters.
    expect(open(many(511)).first).toHaveLength(512);
    expect(refusal(many(512))).toMatch(/^One child of the stack draws at most 512 things/);
  });
});

describe('what a person did to them, on its way to the answer', () => {
  const frameOf = (guest: ReturnType<typeof engine.open>, body: string, state: string) => {
    const frame = compileAnswerUi(wrap(state, body)).map((p) => guest.install(p)).at(-1) as Frame;
    validateFrame(frame);
    return frame;
  };
  const everything = `<stack>
<map label="Pattern" places={[["KBFI", 0, 0], ["You", pos[0], pos[1], "aircraft"]]} rings={[["KBFI", 5]]} step={0.5} onMove={(b, r) => setPos([b, r])} />
<cells label="Legs" items={["Out", "Back", "Hold"]} mark={[leg]} onPress={setLeg} />
<compass label="Course" needles={[[course, "Course"]]} step={5} onChange={setCourse} />
<vectors label="Wind" arrows={[["Wind", wind[0], wind[1]]]} step={10} lengthStep={1} onChange={(b, l) => setWind([b, l])} />
<runway label="Takeoff" length={10000} mark={roll} onMark={setRoll} />
<player label="Leg" step={leg} count={3} onChange={setLeg} />
</stack>`;
  const state = `const [pos,setPos]=useState([225,8]); const [leg,setLeg]=useState(1); const [course,setCourse]=useState(185)
const [wind,setWind]=useState([240,18]); const [roll,setRoll]=useState(900)`;
  test('where something is now is all that matters: moves of the same thing replace each other', () => {
    const guest = engine.open();
    const delivery = createFrameDelivery(() => undefined);
    try {
      delivery.publish(frameOf(guest, everything, state));
      const moves: [tag: string, codes: number[]][] = [
        ['map', [viewHandle(1, 90, 10), viewHandle(1, 91, 10), viewHandle(1, 92, 11)]],
        ['compass', [viewMark(3, 2), viewMark(3, 3), viewMark(3, 4)]],
        ['vectors', [viewHandle(4, 30, 25), viewHandle(4, 31, 25), viewHandle(4, 31, 26)]],
        ['runway', [viewMark(5, 40), viewMark(5, 41), viewMark(5, 42)]],
        // The step of a player, whether a person took it or the page's clock asked for it.
        ['player', [viewMark(6, 0), viewMark(6, 1), viewMark(6, 2)]],
      ];
      for (const [tag, codes] of moves) {
        for (const code of codes) expect(delivery.enqueue(0, code), tag).toBe(true);
        expect(delivery.take(), tag).toEqual([0, codes[2]]);
        expect(delivery.take(), tag).toBeUndefined();
      }
      // One thing after another: the last of each run, in the order they were done.
      for (const code of [viewMark(3, 2), viewMark(3, 3), viewMark(5, 40), viewMark(3, 4), viewMark(6, 1), viewMark(6, 2)]) delivery.enqueue(0, code);
      expect(Array.from({ length: 5 }, () => delivery.take()?.[1])).toEqual([viewMark(3, 3), viewMark(5, 40), viewMark(3, 4), viewMark(6, 2), undefined]);
      // A press is something done, each time: every cell that was pressed is told.
      for (const code of [viewMark(2, 0), viewMark(2, 2), viewMark(2, 0)]) delivery.enqueue(0, code);
      expect(Array.from({ length: 4 }, () => delivery.take()?.[1])).toEqual([viewMark(2, 0), viewMark(2, 2), viewMark(2, 0), undefined]);
    } finally {
      delivery.dispose();
      guest.dispose();
    }
  });
  test('a move that waited for a frame goes to the same thing in it, where it means the same', () => {
    const guest = engine.open();
    const errors: InputRejection[] = [];
    const delivery = createFrameDelivery(() => undefined, (reason) => errors.push(reason));
    try {
      const frame = frameOf(guest, everything, state);
      delivery.publish(frame);
      delivery.enqueue(0, viewHandle(1, 90, 10));
      const first = delivery.take();
      expect(first).toEqual([0, viewHandle(1, 90, 10)]);
      // The next one waits for the answer to the first.
      delivery.enqueue(0, viewHandle(1, 180, 4));
      const next = guest.input(frame.revision, 0, viewHandle(1, 90, 10));
      delivery.publish(delivery.reconcile(next, true));
      expect(delivery.take()).toEqual([0, viewHandle(1, 180, 4)]);
      const last = guest.input(next.revision, 0, viewHandle(1, 180, 4));
      expect(itemsOf(last.nodes)[1].places?.[1]).toEqual(['You', 0, -2, 'aircraft']);
      expect(errors).toEqual([]);
    } finally {
      delivery.dispose();
      guest.dispose();
    }
  });
  test('and is dropped when its steps are others by then, since it would mean another place', () => {
    const guest = engine.open();
    const errors: InputRejection[] = [];
    const delivery = createFrameDelivery(() => undefined, (reason) => errors.push(reason));
    try {
      // Without lengthStep an arrow under 10 long is counted in tenths.
      const frame = frameOf(
        guest,
        '<vectors label="Wind" arrows={[["Wind", wind[0], wind[1]]]} onChange={(b, l) => setWind([b, l])} />',
        'const [wind,setWind]=useState([240,18])'
      );
      expect(itemsOf(frame.nodes)[0].lengthStep).toBe(1);
      delivery.publish(frame);
      delivery.enqueue(0, viewHandle(0, 240, 9));
      expect(delivery.take()).toEqual([0, viewHandle(0, 240, 9)]);
      // Eight steps of one, said before the frame that counts in tenths.
      delivery.enqueue(0, viewHandle(0, 240, 8));
      const next = guest.input(frame.revision, 0, viewHandle(0, 240, 9));
      expect(itemsOf(next.nodes)[0]).toMatchObject({ arrows: [['Wind 240°, 9', 240, 9, 'ink', 'to']], lengthStep: 0.1 });
      delivery.publish(delivery.reconcile(next, true));
      // It is not handed on as 0.8: the page draws what is true, and the next move is counted in the new steps.
      expect(delivery.take()).toBeUndefined();
      expect(errors).toMatchObject([{ code: 'stale-input', index: 0 }]);
    } finally {
      delivery.dispose();
      guest.dispose();
    }
  });
  // One move changes the steps, and a second one was made before the answer to it.
  const wider = 'n > 5 ? 100 : 10';
  test.each<[string, string, number, number, number | undefined]>([
    ['a number line with new steps', `<numberline min={0} max={100} step={n > 5 ? 10 : 1} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), undefined],
    ['a number line with new bounds', `<numberline min={0} max={n > 5 ? 200 : 100} step={1} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), undefined],
    ['a number line as it was', `<numberline min={0} max={100} step={1} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), viewMark(0, 7)],
    ['a timeline of other steps', `<timeline label="Day" min={0} max={100} step={n > 5 ? 10 : 1} spans={[["A", 0, 100]]} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), undefined],
    ['a timeline of another length', `<timeline label="Day" min={0} max={n > 5 ? 200 : 100} step={1} spans={[["A", 0, 100]]} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), undefined],
    ['a timeline as it was', `<timeline label="Day" min={0} max={100} step={1} spans={[["A", 0, 100]]} mark={n} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), viewMark(0, 7)],
    ['a plot whose line is longer', `<plot label="Line" xMin={0} xMax={${wider}} yMin={0} yMax={10} lines={[["L", [[0, 0], [${wider}, 10]]]]} mark={n} step={1} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), undefined],
    ['a plot of another width, whose line is as long', `<plot label="Line" xMin={0} xMax={${wider}} yMin={0} yMax={10} lines={[["L", [[0, 0], [10, 10]]]]} mark={n} step={1} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), viewMark(0, 7)],
    ['a plot of another height, whose mark goes across', `<plot label="Line" xMin={0} xMax={10} yMin={0} yMax={${wider}} lines={[["L", [[0, 0], [10, 10]]]]} mark={n} step={1} onMark={setN} />`, viewMark(0, 6), viewMark(0, 7), viewMark(0, 7)],
  ])('%s', (name, body, one, two, carried) => {
    const guest = engine.open();
    const delivery = createFrameDelivery(() => undefined);
    try {
      const frame = frameOf(guest, body, 'const [n,setN]=useState(2)');
      delivery.publish(frame);
      delivery.enqueue(0, one);
      expect(delivery.take()).toEqual([0, one]);
      delivery.enqueue(0, two);
      const next = guest.input(frame.revision, 0, one);
      // The move went past 5, where the answer takes the other steps or axis.
      const [before, after] = [frame, next].map((f) => itemsOf(f.nodes)[0]);
      expect(after.mark).toBe(6);
      expect(JSON.stringify([after.min, after.max, after.step, after.xMax, after.yMax]) === JSON.stringify([before.min, before.max, before.step, before.xMax, before.yMax])).toBe(name.endsWith('as it was'));
      delivery.publish(delivery.reconcile(next, true));
      expect(delivery.take()?.[1]).toBe(carried);
    } finally {
      delivery.dispose();
      guest.dispose();
    }
  });
});
