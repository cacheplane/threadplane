import { describe, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { acceptsViewInput, view } from './primitives';
import { validateFrame } from './protocol';
import { createRuntime } from './runtime';
import { viewChange, viewChart, viewMark } from './view/codes';
import type { ViewItem } from './api';

// Rows of a table to point out and to press, cells and metrics that say what
// they mean, and a time of day: what a model writes, what the guest makes of
// it, and what the host takes.

const engine = await createRuntime();
const wrap = (state: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' + state + '\nreturn (<stack>\n' + body + '\n</stack>)\n}\n:::';
const itemsOf = (nodes: unknown, n = 0) => (nodes as { items: ViewItem[] }[])[n].items;
function open(body: string, state = 'const [n,setN]=useState(1)') {
  const guest = engine.open();
  try {
    const frame = compileAnswerUi(wrap(state, body)).map((p) => guest.install(p)).at(-1);
    return {
      nodes: frame?.nodes,
      items: itemsOf(frame?.nodes),
      send: (code: number, node = 0) => guest.input(frame?.revision ?? 0, node, code).nodes,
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
    return String(cause ?? message);
  }
  return undefined;
}
/** Whether the host takes these items as one view. */
const sound = (...items: object[]) => view.safeParse({ type: 'view', items }).success;

describe('the rows of a table that are pointed out', () => {
  const table = (props: string) =>
    `<table label="Plans" columns={["Plan","Price"]} rows={[["Free",0],["Pro",20],["Team",50]]} ${props} />`;
  test('are a place from zero, as the mark of a chart is', () => {
    expect(open(table('mark={n}')).items).toEqual([
      {
        tag: 'table',
        depth: 0,
        label: 'Plans',
        head: ['Plan', 'Price'],
        rows: [['Free', '0'], ['Pro', '20'], ['Team', '50']],
        marks: [1],
      },
    ]);
    expect(open(table('mark={0}')).items[0].marks).toEqual([0]);
    // The nearest row, and a number written as text.
    expect(open(table('mark={1.6}')).items[0].marks).toEqual([2]);
    expect(open(table('mark="2"')).items[0].marks).toEqual([2]);
  });
  test('or a list of places, in the order of the rows and each once', () => {
    expect(open(table('mark={[2, 0, 2, n - 1]}')).items[0].marks).toEqual([0, 2]);
  });
  test('or the first cell of a row', () => {
    expect(open(table('mark="Pro"')).items[0].marks).toEqual([1]);
    expect(open(table('mark={["Team", "Free", "Nope"]}')).items[0].marks).toEqual([0, 2]);
  });
  test.each(['{3}', '{-1}', '{null}', '{undefined}', '{false}', '{true}', '""', '"  "', '"Nope"', '{[]}', '{[9, -2, null]}', '{NaN}'])(
    'a place outside the table, such as %s, is none and refuses nothing',
    (mark) => {
      const [item] = open(table(`mark=${mark}`)).items;
      expect(item.marks).toBeUndefined();
      expect(item).not.toHaveProperty('mark');
      expect(item.rows).toHaveLength(3);
    }
  );
  test('a table without rows has none to point out', () => {
    expect(open('<table columns={["A"]} rows={[]} mark={0} />').items[0]).toEqual({ tag: 'table', depth: 0, head: ['A'], rows: [] });
  });
  test.each(['highlight', 'highlights', 'selected', 'active'])('takes %s for its mark', (habit) => {
    expect(open(table(`${habit}={[0, 1]}`)).items[0].marks).toEqual([0, 1]);
  });
  test('a name that every record has is no other name for a prop', () => {
    for (const name of ['constructor', 'toString', 'valueOf', '__proto__'])
      expect(refusal(`<note ${name}="bad">a</note>`)).toMatch(new RegExp(`^Invalid note prop ${name} at line \\d+$`));
  });
  test('the prop itself counts when another name is written too, and the first of two other names', () => {
    expect(open(table('highlight={0} mark={2}')).items[0].marks).toEqual([2]);
    expect(open(table('selected={0} active={2}')).items[0].marks).toEqual([0]);
  });
  test('the host takes places in rising order that are in the table, on a table alone', () => {
    const item = { tag: 'table', depth: 0, head: ['A', 'B'], rows: [['a', '1'], ['b', '2'], ['c', '3']] };
    expect(sound(item)).toBe(true);
    for (const marks of [[0], [2], [0, 1, 2]]) expect(sound({ ...item, marks }), String(marks)).toBe(true);
    for (const marks of [[], [3], [-1], [0.5], [1, 0], [1, 1], ['1'], 1])
      expect(sound({ ...item, marks }), JSON.stringify(marks)).toBe(false);
    // One mark is a chart's. A table says `marks`, and a chart does not.
    expect(sound({ ...item, mark: 1 })).toBe(false);
    const chart = { tag: 'chart', depth: 0, kind: 'bar', label: 'C', labels: ['a', 'b'], series: [['', [1, 2]]] };
    expect(sound({ ...chart, mark: 1 })).toBe(true);
    expect(sound({ ...chart, marks: [1] })).toBe(false);
    expect(sound({ tag: 'facts', depth: 0, rows: [['a', 'b']], marks: [0] })).toBe(false);
    // Up to all 64 rows.
    const rows = Array.from({ length: 64 }, (_, i) => [String(i), 'x']);
    expect(sound({ ...item, rows, marks: rows.map((_, i) => i) })).toBe(true);
  });
});

describe('a table with rows to press', () => {
  const state = 'const [at,setAt]=useState(1); const [picked,setPicked]=useState([0])';
  const table = (props: string) =>
    `<table label="Plans" columns={["Plan","Price"]} rows={[["Free",0],["Pro",20],["Team",50]]} ${props} />`;
  test('gives the place of the row to onMark, which moves the mark', () => {
    const { items, send } = open(table('mark={at} onMark={(i) => setAt(i)}') + '\n<text>{at}</text>', state);
    expect(items[0]).toMatchObject({ tag: 'table', scrub: true, marks: [1] });
    const after = send(viewMark(0, 2));
    expect(itemsOf(after, 0)[0].marks).toEqual([2]);
    expect(itemsOf(after, 1)[0].text).toBe('2');
    // The same code as the mark of a chart.
    expect(viewMark(0, 2)).toBe(viewChart(0, 0, 2));
  });
  test('a setter by its name does as well, and the handler may keep several rows', () => {
    const toggle = '(i) => setPicked(picked.includes(i) ? picked.filter((p) => p !== i) : [...picked, i])';
    const { nodes, send } = open(table('mark={at} onMark={setAt}') + '\n' + table(`mark={picked} onMark={${toggle}}`), state);
    expect(itemsOf(nodes, 1)[0]).toMatchObject({ scrub: true, marks: [0] });
    expect(itemsOf(send(viewMark(0, 0)), 0)[0].marks).toEqual([0]);
    send(viewMark(0, 2), 1);
    expect(itemsOf(send(viewMark(0, 0), 1), 1)[0].marks).toEqual([2]);
  });
  test('needs no mark to begin with: a press may be all the answer wants to know', () => {
    const { items, send } = open(table('onMark={setAt}') + '\n<text>{at}</text>', state);
    expect(items[0]).toMatchObject({ scrub: true });
    expect(items[0].marks).toBeUndefined();
    expect(itemsOf(send(viewMark(0, 0)), 1)[0].text).toBe('0');
  });
  test('takes onSelect for onMark, with any of the names for the mark', () => {
    const { items, send } = open(table('selected={at} onSelect={setAt}'), state);
    expect(items[0]).toMatchObject({ scrub: true, marks: [1] });
    expect(itemsOf(send(viewMark(0, 0)))[0].marks).toEqual([0]);
  });
  test('an empty onMark is left out, so nothing looks like something to press', () => {
    expect(open(table('mark={1} onMark={() => {}}'), state).items[0]).not.toHaveProperty('scrub');
    expect(refusal(table('mark={1} onMark="go"'), state)).toBe('Expected mark callback');
  });
  test('takes a press on one of its rows and nothing else', () => {
    const { items } = open(`<stack>${table('mark={at} onMark={setAt}')}${table('mark={at}')}</stack>`, state);
    for (const row of [0, 1, 2]) expect(acceptsViewInput(items, viewMark(1, row))).toBe(true);
    expect(acceptsViewInput(items, viewMark(1, 3))).toBe(false);
    expect(acceptsViewInput(items, viewChart(1, 0, 0.5))).toBe(false);
    expect(acceptsViewInput(items, viewChart(1, 1, 0))).toBe(false);
    // It is no button, and a table without onMark takes nothing.
    expect(acceptsViewInput(items, 2)).toBe(false);
    expect(acceptsViewInput(items, viewMark(2, 0))).toBe(false);
  });
  test('a chart keeps its own rule: one of the two moves it', () => {
    const { items } = open(
      '<chart kind="bar" label="C" labels={["a","b","c"]} values={[1,2,3]} mark={at} onMark={setAt} />',
      state
    );
    expect(items[0]).toMatchObject({ mark: 1, scrub: true });
    expect(acceptsViewInput(items, viewMark(0, 2))).toBe(true);
    expect(acceptsViewInput(items, viewMark(0, 3))).toBe(false);
  });
  test('a card with such a table in it stays a plain card', () => {
    const { items } = open(`<box onPress={() => setAt(0)}>${table('mark={at} onMark={setAt}')}</box>`, state);
    expect(items[0]).toEqual({ tag: 'box', depth: 0 });
    expect(items[1]).toMatchObject({ tag: 'table', scrub: true });
  });
  test('the host takes it with or without marks, and never as something to change', () => {
    const item = { tag: 'table', depth: 0, head: ['A'], rows: [['a'], ['b']], scrub: true };
    expect(sound(item)).toBe(true);
    expect(sound({ ...item, marks: [1] })).toBe(true);
    expect(sound({ ...item, label: 'T' })).toBe(true);
    for (const wrong of [{ change: true }, { press: true }, { mark: 0 }, { scrub: false }, { disabled: true }])
      expect(sound({ ...item, ...wrong }), JSON.stringify(wrong)).toBe(false);
  });
  test('a press that waits for the answer follows its table, and is dropped with its row', () => {
    const frameOf = (rows: string[][], label = 'Plans') =>
      validateFrame({
        revision: 1,
        nodes: [
          {
            type: 'view',
            items: [
              { tag: 'stack', depth: 0 },
              ...(label === 'Plans' ? [] : [{ tag: 'text', depth: 1, text: 'New above' }]),
              { tag: 'table', depth: 1, label: 'Plans', head: ['Plan'], rows, scrub: true },
            ],
          },
        ],
      });
    const waiting = (after: ReturnType<typeof frameOf>) => {
      const reasons: unknown[] = [];
      const delivery = createFrameDelivery(
        () => undefined,
        (reason) => reasons.push(reason)
      );
      delivery.publish(frameOf([['Free'], ['Pro'], ['Team']]));
      delivery.enqueue(0, viewMark(1, 2));
      delivery.publish(delivery.reconcile(after, true));
      const taken = delivery.take();
      delivery.dispose();
      return [taken, reasons];
    };
    // A text appeared above it: the table is one place further down.
    expect(waiting(frameOf([['Free'], ['Pro'], ['Team']], 'moved'))).toEqual([[0, viewMark(2, 2)], []]);
    // The row it was for is gone.
    expect(waiting(frameOf([['Free'], ['Pro']]))).toEqual([
      undefined,
      [{ code: 'stale-input', index: 0, revision: 1 }],
    ]);
  });
});

describe('a cell that says what it means', () => {
  const table = (rows: string, more = '') => `<table columns={["Host","CPU","Disk"]} rows={${rows}} ${more} />`;
  test('is a value and a tone, kept as text beside where it is', () => {
    const { items } = open(table('[["a", [92, "bad"], "40%"], ["b", "12%", ["81%", "warn"]], [["c", "info"], ["3%", "good"], 5]]'));
    expect(items).toEqual([
      {
        tag: 'table',
        depth: 0,
        head: ['Host', 'CPU', 'Disk'],
        rows: [['a', '92', '40%'], ['b', '12%', '81%'], ['c', '3%', '5']],
        tones: [[0, 1, 'bad'], [1, 2, 'warn'], [2, 0, 'info'], [2, 1, 'good']],
      },
    ]);
  });
  test('takes the other names a model gives a tone', () => {
    const { items } = open(table('[["a", ["1", "red"], ["2", "Warning"]], ["b", ["3", "success"], ["4", "neutral"]]]'));
    expect(items[0].tones).toEqual([[0, 1, 'bad'], [0, 2, 'warn'], [1, 1, 'good'], [1, 2, 'info']]);
  });
  test('takes a record of the two as well', () => {
    const { items } = open(
      table('[["a", {value: 92, tone: "bad"}, {text: "40%", color: "green"}], ["b", {label: "x", status: "warning"}, {value: 1}]]')
    );
    expect(items[0].rows).toEqual([['a', '92', '40%'], ['b', 'x', '1']]);
    expect(items[0].tones).toEqual([[0, 1, 'bad'], [0, 2, 'good'], [1, 1, 'warn']]);
  });
  test.each(['"purple"', '"signal"', '"#ff0000"', '"muted"', '3', 'null', 'undefined', 'false', '""'])(
    'a tone that is none of the four, such as %s, leaves the cell plain and refuses nothing',
    (tone) => {
      const [item] = open(table(`[["a", [92, ${tone}], [7]]]`)).items;
      expect(item.rows).toEqual([['a', '92', '7']]);
      expect(item).not.toHaveProperty('tones');
    }
  );
  test('changes with the state, as the value does', () => {
    const rows = '[["a", [n * 50, n * 50 > 80 ? "bad" : "good"], "x"]]';
    const { items, send } = open(`<input type="range" label="Load" min={0} max={2} value={n} onChange={setN} />\n${table(rows)}`);
    expect(items[0]).toMatchObject({ value: 1 });
    const after = send(viewChange(0, 2));
    expect(itemsOf(after, 1)[0]).toMatchObject({ rows: [['a', '100', 'x']], tones: [[0, 1, 'bad']] });
  });
  test('says what is wrong with a cell it cannot draw', () => {
    expect(refusal(table('[["a", [1, "bad", "bold"], 2]]'))).toBe('A table cell is a value, or a value and a tone');
    expect(refusal(table('[["a", [], 2]]'))).toBe('A table cell is a value, or a value and a tone');
    expect(refusal(table('[["a", [[1], "bad"], 2]]'))).toBe('Expected text');
    expect(refusal(table('[["a", {tone: "bad"}, 2]]'))).toBe('Expected text');
    expect(refusal(table('[["a", null, 2]]'))).toBe('Expected text');
  });
  test('holds up to 64 of them, and says so past that', () => {
    const rows = (count: number) =>
      `{Array.from({length: ${count}}, (_, i) => ["h" + i, [i, "warn"], "x"])}`;
    const full = open(`<table columns={["Host","CPU","Disk"]} rows=${rows(64)} />`).items[0];
    expect(full.tones).toHaveLength(64);
    expect(full.tones?.at(-1)).toEqual([63, 1, 'warn']);
    const two = '{Array.from({length: 33}, (_, i) => ["h" + i, [i, "warn"], [i, "bad"]])}';
    expect(refusal(`<table columns={["Host","CPU","Disk"]} rows=${two} />`)).toBe('A table takes up to 64 toned cells');
  });
  test('the host takes cells of the table row by row, each once, with one of the four tones', () => {
    const item = { tag: 'table', depth: 0, head: ['A', 'B'], rows: [['a', '1'], ['b', '2']] };
    for (const tones of [[[0, 0, 'info']], [[0, 1, 'bad'], [1, 0, 'good'], [1, 1, 'warn']]])
      expect(sound({ ...item, tones }), JSON.stringify(tones)).toBe(true);
    for (const tones of [
      [],
      [[2, 0, 'bad']],
      [[0, 2, 'bad']],
      [[0, 0, 'signal']],
      [[0, 0, 'red']],
      [[0, 0]],
      [[0, 0.5, 'bad']],
      [[1, 0, 'bad'], [0, 1, 'bad']],
      [[0, 1, 'bad'], [0, 1, 'good']],
      [[0, 1, 'bad'], [0, 0, 'good']],
    ])
      expect(sound({ ...item, tones }), JSON.stringify(tones)).toBe(false);
    expect(sound({ tag: 'facts', depth: 0, rows: [['a', 'b']], tones: [[0, 1, 'bad']] })).toBe(false);
    // No more than 64, in a table that has room for more.
    const rows = Array.from({ length: 64 }, (_, i) => [String(i), 'x']);
    const all = rows.flatMap((_, r) => [[r, 0, 'warn'], [r, 1, 'bad']]);
    expect(sound({ ...item, rows, tones: all.slice(0, 64) })).toBe(true);
    expect(sound({ ...item, rows, tones: all.slice(0, 65) })).toBe(false);
  });
});

describe('a metric that says what it means', () => {
  test('folds a separate unit into the displayed value on every edit', () => {
    const { nodes, send } = open(`<input type="range" label="Frequency" min={0} max={4} value={n} onChange={setN} />
      <metric label="Frequency" value={n} unit="Hz" />
      <metric label="Wavelength" value={n ? (12 / n).toFixed(2) : null} unit=" m " detail="At 12 m/s" />`);
    expect(itemsOf(nodes, 1)).toEqual([{ tag: 'metric', depth: 0, label: 'Frequency', text: '1 Hz' }]);
    expect(itemsOf(nodes, 2)[0]).toMatchObject({ text: '12.00 m', detail: 'At 12 m/s' });
    const after = send(viewChange(0, 2));
    expect(itemsOf(after, 1)[0].text).toBe('2 Hz');
    expect(itemsOf(after, 2)[0].text).toBe('6.00 m');
    const zero = send(viewChange(0, 0));
    expect(itemsOf(zero, 1)[0].text).toBe('0 Hz');
    expect(itemsOf(zero, 2)[0].text).toBe('');
  });
  test('keeps formatted values intact and joins bare numbers to their units', () => {
    const reading = (value: string, unit: string) =>
      open(`<metric label="Reading" value="${value}" unit="${unit}" />`).items[0].text;
    expect(reading('12 m', 'm')).toBe('12 m');
    expect(reading('3Hz', 'Hz')).toBe('3Hz');
    expect(reading('12.5%', '%')).toBe('12.5%');
    expect(reading('12.5', '%')).toBe('12.5%');
    expect(reading('-10', '°C')).toBe('-10°C');
    expect(reading('-10', '$')).toBe('-$10');
    expect(reading('1,250', 'ft')).toBe('1,250 ft');
    expect(reading('—', 'km')).toBe('—');
    expect(reading('0', '')).toBe('0');
    expect(refusal('<metric label="A" value={1} unit={["km"]} />')).toMatch(/unit/);
    expect(refusal(`<metric label="A" value={1} unit="${'x'.repeat(65)}" />`)).toMatch(/unit/);
    expect(sound({ tag: 'metric', depth: 0, text: '12', label: 'A', unit: 'm' })).toBe(false);
  });
  test('has one of four tones for its value and one short line under it', () => {
    expect(open('<metric label="Latency" value={n * 480 + " ms"} tone="bad" detail="above the 300 ms limit" />').items).toEqual([
      { tag: 'metric', depth: 0, label: 'Latency', text: '480 ms', tone: 'bad', detail: 'above the 300 ms limit' },
    ]);
    // Neither is needed.
    expect(open('<metric label="Latency" value="480 ms" />').items).toEqual([
      { tag: 'metric', depth: 0, label: 'Latency', text: '480 ms' },
    ]);
  });
  test('takes the other names of a tone, and any other is none', () => {
    const { items } = open(
      `<stack>${['good', 'warn', 'bad', 'info', 'success', 'Warning', 'red', 'neutral', 'purple', 'signal', 'muted', '#ff0000', '']
        .map((tone) => `<metric label="A" value={1} tone="${tone}" />`)
        .join('')}<metric label="A" value={1} tone={3} /><metric label="A" value={1} tone={null} /></stack>`
    );
    expect(items.slice(1).map((p) => p.tone)).toEqual([
      ...['good', 'warn', 'bad', 'info', 'good', 'warn', 'bad', 'info'],
      ...Array(7).fill(undefined),
    ]);
    expect(items.slice(1).every((p) => p.text === '1')).toBe(true);
  });
  test.each(['status', 'state', 'color'])('takes %s for its tone', (habit) => {
    expect(open(`<metric label="A" value={1} ${habit}="danger" />`).items[0]).toMatchObject({ tone: 'bad' });
  });
  test.each(['caption', 'note', 'hint', 'sub', 'subtitle', 'description', 'delta'])('takes %s for its detail', (habit) => {
    expect(open(`<metric label="A" value={1} ${habit}="up 3 since May" />`).items[0]).toMatchObject({ detail: 'up 3 since May' });
  });
  test('the prop itself counts when another name is written too', () => {
    expect(open('<metric label="A" value={1} color="red" tone="good" caption="no" detail="yes" />').items[0]).toMatchObject({
      tone: 'good',
      detail: 'yes',
    });
  });
  test('a detail is one line of text: a number becomes text, and nothing is no detail', () => {
    const detail = (written: string) => open(`<metric label="A" value={1} detail=${written} />`).items[0].detail;
    expect(detail('{-3.2}')).toBe('-3.2');
    expect(detail('{0}')).toBe('0');
    expect(detail('{"  up\\n  3  "}')).toBe('up 3');
    expect(detail('{n > 0 && "over"}')).toBe('over');
    for (const none of ['{n > 5 && "over"}', '{null}', '{undefined}', '""', '"   "'])
      expect(open(`<metric label="A" value={1} detail=${none} />`).items[0], none).not.toHaveProperty('detail');
    expect(refusal('<metric label="A" value={1} detail={[1]} />')).toBe('Expected text');
  });
  test('a detail holds up to 240 characters, and ends in an ellipsis past that', () => {
    expect(open(`<metric label="A" value={1} detail="${'x'.repeat(240)}" />`).items[0].detail).toHaveLength(240);
    expect(open(`<metric label="A" value={1} detail="${'x'.repeat(241)}" />`).items[0].detail).toBe('x'.repeat(239) + '\u2026');
    expect(open(`<metric label="A" value={1} delta="${'x'.repeat(300)}" />`).items[0].detail).toHaveLength(240);
  });
  test('still takes no prop it does not know', () => {
    expect(refusal('<metric label="A" value={1} onPress={() => setN(1)} />')).toMatch(/^Invalid metric prop onPress at line \d+$/);
    expect(refusal('<metric label="A" value={1} size="large" />')).toMatch(/^Invalid metric prop size/);
  });
  test('the host takes one of the four tones and a detail of 1 to 240 characters, on a metric alone', () => {
    const metric = { tag: 'metric', depth: 0, label: 'A', text: '1' };
    expect(sound(metric)).toBe(true);
    for (const tone of ['good', 'warn', 'bad', 'info']) expect(sound({ ...metric, tone, detail: 'x' }), tone).toBe(true);
    expect(sound({ ...metric, detail: 'x'.repeat(240) })).toBe(true);
    for (const wrong of [{ tone: 'signal' }, { tone: 'muted' }, { tone: '#ff0000' }, { tone: 'red' }, { detail: '' }, { detail: ' ' }, { detail: 'x'.repeat(241) }, { detail: 3 }])
      expect(sound({ ...metric, ...wrong }), JSON.stringify(wrong)).toBe(false);
    expect(sound({ tag: 'text', depth: 0, text: 'a', detail: 'x' })).toBe(false);
    expect(sound({ tag: 'note', depth: 0, tone: 'info', text: 'a', detail: 'x' })).toBe(false);
  });
});

describe('a time of day', () => {
  const state = 'const [t,setT]=useState(870)';
  const time = (props: string) => `<input type="time" label="Departure" ${props} onChange={(m) => setT(m)} />`;
  const made = (props: string) => open(time(props), state).items[0];
  test('is whole minutes after midnight, between the ends of the day', () => {
    expect(open(time('value={t}'), state).items).toEqual([
      { tag: 'input', depth: 0, type: 'time', label: 'Departure', value: 870, min: 0, max: 1439, change: true },
    ]);
  });
  test('gives the new minutes to onChange, a number to do sums with', () => {
    const { send } = open(time('value={t}') + '\n<text>{"Arrive " + String(Math.floor((t + 95) / 60)) + ":" + String((t + 95) % 60)}</text>', state);
    const after = send(viewChange(0, 600));
    expect(itemsOf(after, 0)[0].value).toBe(600);
    expect(itemsOf(after, 1)[0].text).toBe('Arrive 11:35');
  });
  test.each([
    ['"14:30"', 870],
    ['"9:05"', 545],
    ['"09:05"', 545],
    ['"14:30:59"', 870],
    ['"00:00"', 0],
    ['"23:59"', 1439],
    ['"2:30 pm"', 870],
    ['"2:30PM"', 870],
    ['"12:15 am"', 15],
    ['"12 pm"', 720],
    ['"9am"', 540],
    ['" 14:30 "', 870],
    ['"870"', 870],
    ['{870.4}', 870],
  ])('takes %s as a value', (written, minutes) => {
    expect(made(`value=${written}`).value).toBe(minutes);
  });
  test('goes round past the end of the day', () => {
    expect(made('value={1500}').value).toBe(60);
    expect(made('value={-30}').value).toBe(1410);
    expect(made('value={1440}').value).toBe(0);
    expect(made('value="24:00"').value).toBe(0);
  });
  test('takes limits as minutes or as written, and a step in minutes', () => {
    expect(made('value={t} min="06:00" max={1320} step={15}')).toMatchObject({ min: 360, max: 1320, step: 15, value: 870 });
    expect(made('value={t} min={360} max="10 pm"')).toMatchObject({ min: 360, max: 1320 });
    // The end of the day is its last minute.
    expect(made('value={t} max="24:00"').max).toBe(1439);
    expect(made('value={t} min={-5} max={2000}')).toMatchObject({ min: 0, max: 1439 });
  });
  test.each(['{1}', '{0}', '{-5}', '{0.4}', '"x"', '{null}', '{undefined}'])('a step of %s is a minute, which the item leaves out', (step) => {
    expect(made(`value={t} step=${step}`)).not.toHaveProperty('step');
  });
  test('a step is whole minutes, half a day at most', () => {
    expect(made('value={t} step={29.6}').step).toBe(30);
    expect(made('value={t} step="15"').step).toBe(15);
    expect(made('value={t} step={5000}').step).toBe(720);
  });
  test('limits that cross each other are none, and a value outside its limits widens them, as for a range', () => {
    expect(made('value={t} min="22:00" max="06:00"')).toMatchObject({ min: 0, max: 1439 });
    expect(made('value={300} min="06:00" max="22:00"')).toMatchObject({ value: 300, min: 300, max: 1320 });
    expect(made('value="23:30" min="06:00" max="22:00"')).toMatchObject({ value: 1410, min: 360, max: 1410 });
  });
  test('says what is wrong with a time it cannot read', () => {
    const none = 'A time input needs a value: minutes after midnight, or "HH:MM"';
    const wrong = 'Expected a time: minutes after midnight, or "HH:MM"';
    expect(refusal('<input type="time" label="A" onChange={setT} />', state)).toBe(none);
    expect(refusal(time('value={null}'), state)).toBe(none);
    expect(refusal(time('value=""'), state)).toBe(none);
    expect(refusal(time('value="soon"'), state)).toBe(wrong);
    expect(refusal(time('value={true}'), state)).toBe(wrong);
    expect(refusal(time('value={0 / 0}'), state)).toBe(wrong);
    expect(refusal(time('value={t} min="early"'), state)).toBe(wrong);
    expect(refusal('<input type="time" label="A" value={t} />', state)).toBe('Expected input callback');
    expect(refusal('<input type="time" value={t} onChange={setT} />', state)).toBeDefined();
  });
  test('has no place for what other fields take', () => {
    const item = made('value={t} display="half past two" checked maxLength={5} placeholder="hh:mm" onEnter={() => setT(0)}');
    expect(item).toEqual({ tag: 'input', depth: 0, type: 'time', label: 'Departure', value: 870, min: 0, max: 1439, change: true });
  });
  test('takes whole minutes within its limits from the page, on any step', () => {
    const { items } = open(
      `<stack>${time('value={t}')}${time('value={t} min="06:00" max="22:00" step={15}')}<input type="time" label="Off" value={t} disabled onChange={setT} /></stack>`,
      state
    );
    for (const minutes of [0, 1, 870, 1439]) expect(acceptsViewInput(items, viewChange(1, minutes)), String(minutes)).toBe(true);
    for (const minutes of [-1, 1440, 870.5, 1e6]) expect(acceptsViewInput(items, viewChange(1, minutes)), String(minutes)).toBe(false);
    // Between its limits, also off its step: the step is how the field counts.
    for (const minutes of [360, 367, 1320]) expect(acceptsViewInput(items, viewChange(2, minutes)), String(minutes)).toBe(true);
    for (const minutes of [0, 359, 1321, 1439]) expect(acceptsViewInput(items, viewChange(2, minutes)), String(minutes)).toBe(false);
    expect(acceptsViewInput(items, viewChange(3, 600))).toBe(false);
    // It is no button, and takes no text.
    expect(acceptsViewInput(items, 2)).toBe(false);
    expect(acceptsViewInput(items, { item: 1, text: '10:00' })).toBe(false);
    expect(acceptsViewInput(items, { item: 1, enter: true })).toBe(false);
  });
  test('another control can move its limits past it, and it follows', () => {
    const { send } = open(
      `<input type="checkbox" label="Mornings only" checked={early} onChange={setEarly} />\n${time('value={t} min="06:00" max={early ? "12:00" : "22:00"}')}`,
      'const [t,setT]=useState(870); const [early,setEarly]=useState(false)'
    );
    // As a range does: the nearest time the new limits allow, through its own handler.
    expect(itemsOf(send(viewChange(0, true)), 1)[0]).toMatchObject({ value: 720, min: 360, max: 720 });
  });
  test('the host takes whole minutes of one day, with limits around the value', () => {
    const item = { tag: 'input', depth: 0, type: 'time', label: 'A', value: 870, min: 0, max: 1439, change: true };
    expect(sound(item)).toBe(true);
    expect(sound({ ...item, step: 15, disabled: true })).toBe(true);
    expect(sound({ ...item, value: 0, min: 0, max: 0 })).toBe(true);
    for (const wrong of [
      { value: undefined },
      { value: 870.5 },
      { value: 1440, max: 1440 },
      { value: -1, min: -1 },
      { min: undefined },
      { max: undefined },
      { min: 900 },
      { max: 800 },
      { min: 0.5 },
      { step: 0.5 },
      { step: 1.5 },
      { display: '14:30' },
      { checked: true },
      { maxLength: 5 },
      { enter: true },
      { text: '14:30' },
      { change: undefined },
      { label: undefined },
    ])
      expect(sound({ ...item, ...wrong }), JSON.stringify(wrong)).toBe(false);
  });
});

describe('columns that stand out', () => {
  const grid = (props: string) =>
    `<table columns={["TC", "MH", "2"]} rows={[["049", "051", "9"]]} ${props} />`;
  const strong = (props: string) => open(grid(props)).items[0].strong;
  test('are given by name or by place, one or several', () => {
    expect(strong('strong={1}')).toEqual([1]);
    expect(strong('strong="MH"')).toEqual([1]);
    expect(strong('strong={["2", "TC", 0]}')).toEqual([0, 2]);
    expect(strong('strong="1"')).toEqual([1]);
    expect(strong('bold="MH"')).toEqual([1]);
    expect(strong('emphasis={n}')).toEqual([1]);
  });
  test('and one that is not there is none', () => {
    for (const none of ['', 'strong', 'strong={3}', 'strong={-1}', 'strong="Var"', 'strong=""', 'strong={null}', 'strong={[]}'])
      expect(strong(none), none).toBeUndefined();
  });
  test('the host takes places in the table, in their order', () => {
    const [item] = open(grid('')).items;
    const sound = (strong: unknown) => view.safeParse({ type: 'view', items: [{ ...item, strong }] }).success;
    for (const good of [[0], [0, 2]]) expect(sound(good)).toBe(true);
    for (const bad of [[], [3], [1, 0], [1, 1], ['1'], 1]) expect(sound(bad), JSON.stringify(bad)).toBe(false);
  });
});
