import { describe, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { acceptsViewInput, view } from './primitives';
import { validateFrame } from './protocol';
import { createRuntime } from './runtime';
import { viewChange } from './view/codes';
import type { ViewItem } from './api';

const engine = await createRuntime();
const wrap = (state: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' + state + '\nreturn (<stack>\n' + body + '\n</stack>)\n}\n:::';
const itemsOf = (nodes: unknown, n = 0) => (nodes as { items: ViewItem[] }[])[n].items;
function open(body: string, state = 'const [n,setN]=useState(0)') {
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

describe('a color that says what a thing means', () => {
  const names = {
    good: ['good', 'success', 'ok', 'positive', 'green'],
    warn: ['warn', 'warning', 'caution', 'amber', 'yellow', 'orange'],
    bad: ['bad', 'danger', 'error', 'negative', 'red', 'critical'],
    info: ['info', 'note', 'blue', 'neutral'],
  };
  test.each(Object.entries(names))('%s has the other names a model gives it', (paint, written) => {
    const { items } = open(`<stack>${written.map((name) => `<text tone="${name}">a</text>`).join('')}</stack>`);
    expect(items.slice(1).map((p) => p.tone)).toEqual(written.map(() => paint));
  });
  test('is taken wherever a paint is: words, a card, and the fill and edge of a shape', () => {
    const { items } = open(
      `<stack><text tone="Red">a</text><box fill="success"><text>b</text></box>
<svg width={90} height={40} label="Lights"><rect x={0} y={0} width={30} height={30} fill="green" stroke="caution"/><line x1={0} y1={35} x2={90} y2={35} stroke="info"/></svg></stack>`
    );
    expect(items.map((p) => [p.tag, p.tone ?? p.fill, p.stroke])).toEqual([
      ['stack', undefined, undefined],
      ['text', 'bad', undefined],
      ['box', 'good', undefined],
      ['text', undefined, undefined],
      ['svg', undefined, undefined],
      ['rect', 'good', 'warn'],
      ['line', undefined, 'info'],
    ]);
  });
  test('leaves a color of its own and the other theme colors as they are', () => {
    const { items } = open('<stack><text tone="#0A0">a</text><text tone="muted">b</text><text tone="signal">c</text></stack>');
    expect(items.slice(1).map((p) => p.tone)).toEqual(['#00aa00', 'muted', 'signal']);
    // A word that names no color is still refused, by the name of its prop.
    expect(refusal('<text tone="shiny">a</text>')).toContain('tone');
  });
  test('the host takes the four names for any paint, and no fifth', () => {
    for (const paint of Object.keys(names)) {
      expect(sound({ tag: 'text', depth: 0, text: 'a', tone: paint })).toBe(true);
      expect(sound({ tag: 'box', depth: 0, fill: paint })).toBe(true);
      expect(
        sound(
          { tag: 'svg', depth: 0, width: 9, height: 9, label: 'S' },
          { tag: 'circle', depth: 1, cx: 4, cy: 4, r: 3, fill: paint, stroke: paint }
        )
      ).toBe(true);
    }
    expect(sound({ tag: 'text', depth: 0, text: 'a', tone: 'success' })).toBe(false);
  });
});

describe('a note', () => {
  test('is one item: its tone, its label and its words', () => {
    const { items } = open('<note tone="warn" label="Rule of thumb">Keep {n + 3} in mind.</note>');
    expect(items).toEqual([
      { tag: 'note', depth: 0, tone: 'warn', label: 'Rule of thumb', text: 'Keep 3 in mind.' },
    ]);
  });
  test('says info unless it says one of the other three', () => {
    const { items } = open(
      `<stack><note>a</note><note tone="good">b</note><note tone="bad">c</note>
<note tone="tip">d</note><note tone="caution">e</note><note tone="danger">f</note><note tone="success">g</note>
<note tone="signal">h</note><note tone="#ff0000">i</note><note tone={3}>j</note></stack>`
    );
    expect(items.slice(1).map((p) => p.tone)).toEqual([
      'info', 'good', 'bad', 'info', 'warn', 'bad', 'good', 'info', 'info', 'info',
    ]);
  });
  test.each(['type', 'kind', 'variant', 'level'])('takes %s for its tone and title for its label', (habit) => {
    const { items } = open(`<note ${habit}="warning" title="Gusts">Add half.</note>`);
    expect(items[0]).toEqual({ tag: 'note', depth: 0, tone: 'warn', label: 'Gusts', text: 'Add half.' });
  });
  test('the prop itself counts when both are written, and the first other name when two are', () => {
    const { items } = open(
      '<stack><note type="danger" tone="good" title="No" label="Yes">a</note><note kind="error" level="ok">b</note></stack>'
    );
    expect(items.slice(1)).toMatchObject([
      { tone: 'good', label: 'Yes' },
      { tone: 'bad' },
    ]);
  });
  test('holds text, as a text does', () => {
    expect(refusal('<note><text>a</text></note>')).toBe('Expected text');
    expect(refusal('<note onPress={() => setN(1)}>a</note>')).toMatch(/^Invalid note prop onPress at line \d+$/);
    expect(refusal('<note label="A"><text>a</text></note>')).toBe('Expected text');
  });
  test('without words is not drawn, and with only a label says that', () => {
    const { nodes } = open('<stack><text>a</text><note tone="bad">{n > 0 && "Too many"}</note></stack>\n<note>{""}</note>\n<note tone="warn" label="Check the fuel" />');
    expect(itemsOf(nodes, 0)).toEqual([
      { tag: 'stack', depth: 0 },
      { tag: 'text', depth: 1, text: 'a' },
    ]);
    // Alone in its part it leaves what a condition that is false leaves.
    expect(itemsOf(nodes, 1)).toEqual([{ tag: 'stack', depth: 0 }]);
    expect(itemsOf(nodes, 2)).toEqual([
      { tag: 'note', depth: 0, tone: 'warn', text: 'Check the fuel' },
    ]);
  });
  test('the host draws it only with one of the four tones and with words', () => {
    const note = { tag: 'note', depth: 0, tone: 'info', text: 'a' };
    expect(sound(note)).toBe(true);
    expect(sound({ ...note, label: 'A' })).toBe(true);
    for (const wrong of [{ tone: 'signal' }, { tone: undefined }, { text: ' ' }, { text: undefined }, { press: true }, { size: 'small' }])
      expect(sound({ ...note, ...wrong }), JSON.stringify(wrong)).toBe(false);
    expect(sound(note, { tag: 'text', depth: 1, text: 'in it' })).toBe(false);
  });
});

describe('a badge', () => {
  test('is a few words in a tone, beside what it is about', () => {
    const { items } = open('<row><text>KJFK</text><badge tone="good">VFR</badge><badge variant="error">{n} late</badge><badge>New</badge></row>');
    expect(items.slice(1)).toEqual([
      { tag: 'text', depth: 1, text: 'KJFK' },
      { tag: 'badge', depth: 1, tone: 'good', text: 'VFR' },
      { tag: 'badge', depth: 1, tone: 'bad', text: '0 late' },
      { tag: 'badge', depth: 1, tone: 'info', text: 'New' },
    ]);
  });
  test('holds up to 80 characters, and ends in an ellipsis past that', () => {
    expect(open(`<badge>${'x'.repeat(80)}</badge>`).items[0].text).toHaveLength(80);
    expect(open(`<badge>${'x'.repeat(81)}</badge>`).items[0].text).toBe('x'.repeat(79) + '\u2026');
    const badge = { tag: 'badge', depth: 0, tone: 'warn', text: 'x'.repeat(80) };
    expect(sound(badge)).toBe(true);
    expect(sound({ ...badge, text: 'x'.repeat(81) })).toBe(false);
    expect(sound({ ...badge, tone: 'ink' })).toBe(false);
    expect(sound({ ...badge, text: '' })).toBe(false);
    expect(sound({ ...badge, label: 'A' })).toBe(false);
  });
  test('without words is not drawn', () => {
    expect(open('<row><text>a</text><badge tone="bad">{n > 0 && "Late"}</badge></row>').items).toHaveLength(2);
    expect(refusal('<badge label="A">a</badge>')).toMatch(/^Invalid badge prop label/);
  });
});

describe('facts', () => {
  test('are names and values, with numbers as text', () => {
    const { items } = open('<facts label="Decoded" rows={[["Wind", "240° at 18 kt"], ["Visibility", 10], ["Gusts", n > 0]]} />');
    expect(items).toEqual([
      {
        tag: 'facts',
        depth: 0,
        label: 'Decoded',
        rows: [['Wind', '240° at 18 kt'], ['Visibility', '10'], ['Gusts', 'false']],
      },
    ]);
  });
  test.each(['items', 'data', 'pairs'])('takes %s for its rows', (habit) => {
    expect(open(`<facts ${habit}={[["a", 1]]} />`).items[0].rows).toEqual([['a', '1']]);
  });
  test('takes each row as a record of the two as well', () => {
    const { items } = open(
      '<facts rows={[{label: "Wind", value: 240}, {name: "Sky", value: "Clear"}, {key: "QNH", value: "1013"}, {term: "CAVOK", definition: "Ceiling and visibility OK"}, ["Plain", "pair"]]} />'
    );
    expect(items[0].rows).toEqual([
      ['Wind', '240'],
      ['Sky', 'Clear'],
      ['QNH', '1013'],
      ['CAVOK', 'Ceiling and visibility OK'],
      ['Plain', 'pair'],
    ]);
  });
  test('says what is wrong with rows it cannot draw', () => {
    const row = 'Each row of facts is a name and a value';
    expect(refusal('<facts rows={[["a", "b", "c"]]} />')).toBe(row);
    expect(refusal('<facts rows={[["a"]]} />')).toBe(row);
    expect(refusal('<facts rows={["a"]} />')).toBe(row);
    expect(refusal('<facts rows={[{label: "a"}]} />')).toBe(row);
    expect(refusal('<facts rows={[["a", null]]} />')).toBe(row);
    expect(refusal('<facts rows="a" />')).toBe('Expected a list of facts rows');
    expect(refusal('<facts label="A" />')).toBe('Expected a list of facts rows');
    expect(refusal('<facts rows={Array.from({length: 33}, (_, i) => [i, i])} />')).toBe('facts takes up to 32 rows');
    expect(open('<facts rows={Array.from({length: 32}, (_, i) => [i, i])} />').items[0].rows).toHaveLength(32);
    // None at all is a list that happens to be empty, as for a table.
    expect(open('<facts rows={[]} />').items[0].rows).toEqual([]);
  });
  test('the host draws up to 32 rows of two', () => {
    const facts = { tag: 'facts', depth: 0, rows: [['a', 'b']] };
    expect(sound(facts)).toBe(true);
    expect(sound({ ...facts, label: 'A' })).toBe(true);
    expect(sound({ ...facts, rows: Array.from({ length: 32 }, () => ['a', 'b']) })).toBe(true);
    expect(sound({ ...facts, rows: Array.from({ length: 33 }, () => ['a', 'b']) })).toBe(false);
    expect(sound({ ...facts, rows: [['a', 'b', 'c']] })).toBe(false);
    expect(sound({ ...facts, rows: [['a']] })).toBe(false);
    expect(sound({ ...facts, rows: undefined })).toBe(false);
    expect(sound({ ...facts, head: ['a', 'b'] })).toBe(false);
    expect(sound(facts, { tag: 'text', depth: 1, text: 'in it' })).toBe(false);
  });
});

describe('details', () => {
  test('hold what a stack holds, one deeper', () => {
    const { items, send } = open(
      '<details label="How this is worked out"><text>{n} so far</text><input type="checkbox" label="More" checked={n > 0} onChange={(on) => setN(on ? 1 : 0)} /><row><badge>a</badge></row></details>'
    );
    expect(items).toEqual([
      { tag: 'details', depth: 0, label: 'How this is worked out' },
      { tag: 'text', depth: 1, text: '0 so far' },
      { tag: 'input', depth: 1, type: 'checkbox', label: 'More', checked: false, change: true },
      { tag: 'row', depth: 1 },
      { tag: 'badge', depth: 2, tone: 'info', text: 'a' },
    ]);
    expect(itemsOf(send(viewChange(2, true)))[1].text).toBe('1 so far');
  });
  test.each(['summary', 'title'])('take %s for the label', (habit) => {
    expect(open(`<details ${habit}="Steps"><text>a</text></details>`).items[0]).toEqual({
      tag: 'details',
      depth: 0,
      label: 'Steps',
    });
  });
  test('start closed unless they say open', () => {
    const { items } = open(
      '<stack><details label="A" open><text>a</text></details><details label="B" open={n > 0}><text>b</text></details><details label="C" open={true}><text>c</text></details></stack>'
    );
    expect(items.filter((p) => p.tag === 'details').map((p) => p.open)).toEqual([true, undefined, true]);
  });
  test('need a label', () => {
    expect(refusal('<details><text>a</text></details>')).toBe('details needs a label at line 4');
    expect(refusal('<details label={n > 0 ? "More" : ""}><text>a</text></details>')).toBe('details needs a label');
    expect(refusal('<details label={n}><text>a</text></details>')).toBe('details needs a label');
  });
  test('a card with details in it stays a plain card', () => {
    const { items } = open('<box label="Card" onPress={() => setN(1)}><details label="More"><text>a</text></details></box>');
    expect(items[0]).toEqual({ tag: 'box', depth: 0, label: 'Card' });
  });
  test('the host takes them as a holder outside a drawing', () => {
    const details = { tag: 'details', depth: 0, label: 'More' };
    expect(sound(details)).toBe(true);
    expect(sound({ ...details, open: true }, { tag: 'text', depth: 1, text: 'a' }, { ...details, depth: 1 }, { tag: 'text', depth: 2, text: 'b' })).toBe(true);
    expect(sound({ ...details, label: undefined })).toBe(false);
    expect(sound({ ...details, open: false })).toBe(false);
    expect(sound({ ...details, text: 'a' })).toBe(false);
    expect(sound(details, { tag: 'circle', depth: 1, cx: 1, cy: 1, r: 1 })).toBe(false);
    expect(sound({ tag: 'svg', depth: 0, width: 9, height: 9, label: 'S' }, { ...details, depth: 1 })).toBe(false);
    expect(
      sound({ tag: 'box', depth: 0, press: true, label: 'Card' }, { ...details, depth: 1 })
    ).toBe(false);
  });
});

describe('a choice', () => {
  const state = 'const [rwy,setRwy]=useState("22"); const [i,setI]=useState(0); const [size,setSize]=useState(null)';
  test('has the value of a select: one of its options, by its words or its place', () => {
    const { nodes, send } = open(
      `<choice label="Runway" options={["27","22"]} value={rwy} onChange={setRwy} />
<choice label="Place" options={["a","b","c"]} value={i} onChange={setI} />
<choice label="Size" options={[2,4,8]} value={size} onChange={setSize} />
<choice label="Unit" value={rwy} onChange={setRwy}><option value="27">Left</option><option value="22">Right</option></choice>
<text>{rwy + " " + i + " " + size}</text>`,
      state
    );
    expect(itemsOf(nodes, 0)).toEqual([
      { tag: 'choice', depth: 0, label: 'Runway', options: ['27', '22'], value: 1, change: true },
    ]);
    expect(itemsOf(nodes, 1)[0]).toMatchObject({ options: ['a', 'b', 'c'], value: 0 });
    // Nothing chosen yet.
    expect(itemsOf(nodes, 2)[0]).toMatchObject({ options: ['2', '4', '8'], value: -1 });
    expect(itemsOf(nodes, 3)[0]).toMatchObject({ options: ['Left', 'Right'], value: 1 });
    send(viewChange(0, 0), 0);
    send(viewChange(0, 2), 1);
    const after = send(viewChange(0, 1), 2);
    expect(itemsOf(after, 4)[0].text).toBe('27 2 4');
    expect(itemsOf(after, 3)[0].value).toBe(0);
  });
  test('takes only a place among its options, and nothing when it is off', () => {
    const { items } = open(
      '<stack><choice label="Runway" options={["27","22"]} value="27" onChange={setN} /><choice label="Gear" options={["Up","Down"]} value="Up" disabled onChange={setN} /></stack>'
    );
    expect(items[2]).toMatchObject({ tag: 'choice', disabled: true });
    expect(acceptsViewInput(items, viewChange(1, 1))).toBe(true);
    expect(acceptsViewInput(items, viewChange(1, 2))).toBe(false);
    expect(acceptsViewInput(items, viewChange(1, -1))).toBe(false);
    expect(acceptsViewInput(items, viewChange(1, 0.5))).toBe(false);
    expect(acceptsViewInput(items, viewChange(2, 1))).toBe(false);
    // It is no button.
    expect(acceptsViewInput(items, 2)).toBe(false);
  });
  test('a choice that is no longer offered becomes the first one', () => {
    const { send } = open(
      `<choice label="Country" options={["US","FR"]} value={c} onChange={setC}/>
<choice label="City" options={cities[c]} value={t} onChange={setT}/>
<text>{t}</text>`,
      'const cities={US:["NYC","LA"],FR:["Paris","Nice"]}; const [c,setC]=useState("US"); const [t,setT]=useState("LA")'
    );
    const after = send(viewChange(0, 1));
    expect(itemsOf(after, 1)[0]).toEqual({
      tag: 'choice',
      depth: 0,
      label: 'City',
      options: ['Paris', 'Nice'],
      value: 0,
      change: true,
    });
    expect(itemsOf(after, 2)[0].text).toBe('Paris');
  });
  test('a choice that waits for the answer is dropped when its options changed meaning', () => {
    const frameOf = (options: string[]) =>
      validateFrame({
        revision: 1,
        nodes: [{ type: 'view', items: [{ tag: 'choice', depth: 0, label: 'City', options, value: 0, change: true }] }],
      });
    const reasons: unknown[] = [];
    const delivery = createFrameDelivery(
      () => undefined,
      (reason) => reasons.push(reason)
    );
    delivery.publish(frameOf(['NYC', 'LA']));
    delivery.enqueue(0, viewChange(0, 1));
    delivery.publish(delivery.reconcile(frameOf(['Paris', 'Nice']), true));
    expect(delivery.take()).toBeUndefined();
    expect(reasons).toEqual([{ code: 'stale-input', index: 0, revision: 1 }]);
    // The same option in the same place is still what the person chose.
    delivery.enqueue(0, viewChange(0, 1));
    delivery.publish(delivery.reconcile(frameOf(['Paris', 'Nice']), true));
    expect(delivery.take()).toEqual([0, viewChange(0, 1)]);
    delivery.dispose();
  });
  test('needs what a select needs', () => {
    expect(refusal('<choice label="A" options={["a","b"]} value="a" />')).toBe('Expected input callback');
    expect(refusal('<choice label="A" options="ab" value="a" onChange={setN} />')).toBe('Expected a list of options');
    expect(refusal('<choice label="A" value="a" onChange={setN}><text>a</text></choice>')).toBe('Expected option');
    expect(refusal('<choice options={["a","b"]} value="a" onChange={setN} />')).toBeDefined();
    expect(refusal('<choice label="A" options={["a","b"]} value="a" onChange={setN} onPress={() => setN(1)} />')).toMatch(
      /^Invalid choice prop onPress/
    );
  });
  test('the host takes it with a label, options and a place among them', () => {
    const choice = { tag: 'choice', depth: 0, label: 'A', options: ['a', 'b'], value: 0, change: true };
    expect(sound(choice)).toBe(true);
    expect(sound({ ...choice, value: -1, disabled: true })).toBe(true);
    for (const wrong of [{ value: 2 }, { value: 0.5 }, { value: undefined }, { label: undefined }, { options: undefined }, { options: [] }, { change: undefined }, { press: true }, { text: 'a' }])
      expect(sound({ ...choice, ...wrong }), JSON.stringify(wrong)).toBe(false);
    // In a card that is one button it would be a control inside a control.
    expect(sound({ tag: 'box', depth: 0, press: true, label: 'Card' }, { ...choice, depth: 1 })).toBe(false);
  });
});

describe('words too many for their place', () => {
  const long = (n: number) => 'x'.repeat(n);
  const cut = (n: number) => 'x'.repeat(n - 1) + '\u2026';
  test('a name ends in an ellipsis, and the answer is drawn', () => {
    const { items } = open(
      `<stack>
<input type="range" label="${long(130)}" min={0} max={9} value={n} onChange={setN} />
<metric label="${long(121)}" value={n} />
<details label="${long(200)}"><text>a</text></details>
<svg width={40} height={20} label="${long(400)}"><circle cx={10} cy={10} r={4} /></svg>
<chart kind="bar" label="${long(121)}" labels={["${long(121)}", "b"]} values={[1, 2]} />
<select label="A" options={["${long(121)}", "b"]} value="b" onChange={setN} />
<note label="${long(121)}">a</note>
</stack>`
    );
    const named = items.filter((p) => p.label && p.label !== 'A');
    expect(named.map((p) => p.tag)).toEqual(['input', 'metric', 'details', 'svg', 'chart', 'note']);
    for (const p of named) expect(p.label, p.tag).toBe(cut(120));
    expect(items.find((p) => p.tag === 'chart')?.labels).toEqual([cut(120), 'b']);
    expect(items.find((p) => p.tag === 'select')).toMatchObject({ options: [cut(120), 'b'], value: 1 });
    // One that fits is left as it is.
    expect(open(`<metric label="${long(120)}" value={1} />`).items[0].label).toBe(long(120));
  });
  test('the choice a person makes is still the whole of what the answer wrote', () => {
    const { items, send } = open(
      `<stack><select label="A" options={["${long(121)}", "b"]} value={n === 0 ? "b" : "${long(121)}"} onChange={(v) => setN(v.length)} /><text>{n}</text></stack>`
    );
    expect(items[1].value).toBe(1);
    expect(itemsOf(send(viewChange(1, 0)))[2].text).toBe('121');
  });
  test('a cell, a paragraph and a pill hold what wraps, and are cut past that', () => {
    const { items } = open(
      `<stack>
<table columns={["A", "${long(601)}"]} rows={[["${long(600)}", ["${long(700)}", "good"]]]} />
<facts rows={[["${long(601)}", "${long(10)}"]]} />
<text>${long(1024)}</text>
<text>${long(1025)}</text>
<note tone="warn">${long(2000)}</note>
<button onPress={() => setN(1)}>${long(1100)}</button>
</stack>`
    );
    const [, table, facts, fits, text, note, button] = items;
    expect(table.head).toEqual(['A', cut(600)]);
    expect(table.rows).toEqual([[long(600), cut(600)]]);
    expect(table.tones).toEqual([[0, 1, 'good']]);
    expect(facts.rows).toEqual([[cut(600), long(10)]]);
    expect(fits.text).toBe(long(1024));
    for (const p of [text, note, button]) expect(p.text, p.tag).toBe(cut(1024));
    expect(sound({ tag: 'facts', depth: 0, rows: [[long(600), long(601)]] })).toBe(false);
  });
  test('an ellipsis never follows half a character', () => {
    const plane = '\u{1f6eb}';
    expect(open(`<badge>${plane.repeat(41)}</badge>`).items[0].text).toBe(plane.repeat(39) + '\u2026');
    expect(open(`<metric label="${'a' + plane.repeat(60)}" value={1} />`).items[0].label).toBe('a' + plane.repeat(59) + '\u2026');
  });
});
