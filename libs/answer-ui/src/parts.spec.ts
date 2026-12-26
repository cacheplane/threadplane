import { describe, expect, test } from 'vitest';
import type { ViewItem } from './api';
import { compileAnswerUi } from './compiler-api';
import { partTags } from './parts';
import { acceptsViewInput, view } from './primitives';
import { validateFrame } from './protocol';
import { createRuntime } from './runtime';
import { stepCount, stepPlace, viewChange, viewChart, viewHandle, viewMark } from './view/codes';

// The nine tags that each draw one thing, from the JSX a model writes to the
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
    expect(refusal(`<code value={"${'x'.repeat(241)}"} />`)).toBe(
      'code line 1 is longer than 240 characters: break or shorten it'
    );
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
    expect(refusal(`<tokens parts={[["${'x'.repeat(61)}","long"]]} />`)).toBe(
      'tokens part 1 holds up to 60 characters and this has 61: shorten or split it'
    );
    expect(refusal('<tokens parts={Array.from({length: 41}, (_, i) => ["p" + i, "part"])} />')).toBe(
      'tokens holds up to 40 parts and this has 41: join some or show fewer'
    );
    expect(refusal('<tokens parts={[["a","b"]]} onMark={3} />')).toBe('tokens onMark must be a function');
  });
});

describe('plot', () => {
  const stall =
    'lines={[["Stall speed", Array.from({length: 16}, (_, i) => [i * 5, Number((48 * Math.sqrt(1 / Math.cos(i * 5 * Math.PI / 180))).toFixed(1))])]]}';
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
      'plot lines: "a" has a point that is not two finite numbers, at place 2'
    );
    expect(refusal('<plot label="a" areas={[["a", [[0, 1], [1, 2]]]]} />')).toBe('plot areas: "a" needs 3 points or more, and has 2');
    expect(refusal('<plot label="a" logY lines={[["a", [[0, 0], [1, 2]]]]} />')).toBe(
      'plot logY: "a" has the value 0, and a log axis has no place for zero or less'
    );
    expect(refusal('<plot label="a" lines={[["a", [[0, 1], [1, 2]]]]} onMark="yes" />')).toBe('plot onMark: expected a function');
    expect(refusal('<plot label="a" lines={Array.from({length: 7}, (_, i) => ["l" + i, [[0, i], [1, i]]])} />')).toBe(
      'plot lines: takes at most 6, and this has 7'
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
    expect(refusal('<meter label="a" parts={[]} />')).toBe('meter: parts are empty');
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
    expect(refusal('<timeline label="a" spans={[]} />')).toBe('timeline: spans are empty');
    expect(refusal('<timeline label="a" spans={[[null, 1, 2]]} />')).toBe('timeline: spans are [name, from, to]');
    expect(refusal('<timeline label="a" spans={[["a", "soon", 2]]} />')).toBe('timeline: the start of a span must be a number, or a time such as "14:30"');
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
    expect(refusal(`<formula value="${'x'.repeat(401)}" />`)).toBe('formula: line 1 is longer than 400 characters');
    const { refuses } = open('<formula lines={["a = b", "b = c"]} mark={0} />');
    for (const code of [1, viewMark(0, 1), viewChange(0, 1)]) expect(refuses(code)).toBe(true);
  });
});

describe('steps', () => {
  const items = 'items={["Pitch for best glide", ["Pick a field", "Into the wind"], "Run the checklist"]}';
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
    expect(refusal(`<steps items={["${'x'.repeat(241)}"]} />`)).toBe('steps: step 1 is longer than 240 characters');
    expect(refusal('<steps items={["a"]} checked="yes" onChange={(i) => setN(i)} />')).toBe(
      'steps: checked must be a list of true and false, one for each step'
    );
    expect(refusal('<steps items={["a"]} onMark="go" />')).toBe('steps: onMark must be a function');
  });
});

describe('all nine', () => {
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
    expect(partTags).toHaveLength(9);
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
    // The host holds a frame to the same.
    const box = { tag: 'box', depth: 0, press: true, label: 'a' };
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
<choice label="Runway" options={["14R", "32L"]} value={runway} onChange={setRunway} />
<input type="range" label="Gust" min={0} max={40} value={gust} onChange={setGust} />
<table columns={["Leg", "Fuel"]} rows={[["Out", 12], ["Back", 12]]} />
<chart kind="bar" label="Burn" labels={["Out", "Back"]} values={[12, 12]} />
<button onPress={() => setBank(0)}>Level</button>
</stack>`,
      `const [part,setPart]=useState(2); const [bank,setBank]=useState(30); const [cg,setCg]=useState([41, 2000]); const [at,setAt]=useState(900)
const [said,setSaid]=useState(0); const [node,setNode]=useState(0); const [done,setDone]=useState([false, false, false])
const [runway,setRunway]=useState("14R"); const [gust,setGust]=useState(22)`
    );
    const tags = first.map((p) => p.tag);
    for (const tag of partTags) expect(tags).toContain(tag);
    // Each of them is one item, whatever it holds, so a view of 128 has room for many.
    expect(first).toHaveLength(25);
    expect(view.safeParse({ type: 'view', items: first }).success).toBe(true);
    const at = (tag: string, nth = 0) => first.flatMap((p, i) => (p.tag === tag ? [i] : []))[nth];
    // Every one that takes input takes it at its own place among the others.
    expect(send(viewMark(at('tokens'), 0))[at('tokens')].mark).toBe(0);
    expect(send(viewMark(at('plot'), 12))[at('plot')].mark).toBe(60);
    expect(send(viewHandle(at('plot', 1), 0, 0))[at('plot', 1)].handle).toEqual(first[at('plot', 1)].grid?.filter((_, i) => i % 3 === 0));
    expect(send(viewMark(at('timeline'), 6))[at('timeline')].mark).toBe(750);
    expect(send(viewMark(at('sequence'), 1))[at('sequence')].mark).toBe(1);
    expect(send(viewMark(at('graph'), 2))[at('graph')].marked).toEqual([2]);
    const after = send(viewChart(at('steps'), 1, 1));
    expect(after[at('steps')].done).toEqual([false, true, false]);
    // And what the others show follows: the facts read the bank and the step.
    expect(after[at('facts')].rows).toEqual([['Bank', '60'], ['Step', '1']]);
    // The older controls beside them are what they were.
    expect(send(viewChange(at('choice'), 1))[at('choice')].value).toBe(1);
    expect(send(at('button') + 1)[at('plot')].mark).toBe(0);
  });
  test('a view of them is too large at more than 128 items, as any other', () => {
    const many = (count: number) =>
      '<stack>' + Array.from({ length: count }, (_, i) => `<meter label="m${i}" value={${i}} />`).join('\n') + '</stack>';
    // The stack and 127 meters.
    expect(open(many(127)).first).toHaveLength(128);
    // The guest says of a view that is too long what it says of anything it cannot place.
    expect(refusal(many(128))).toBe('Expected primitive');
  });
});
