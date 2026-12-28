import { afterEach, describe, expect, test } from 'vitest';
import type { Frame, InputRejection, InputValue, TextEdit } from './api';
import { compileAnswerUi } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { viewChange, viewEnter, viewText } from './index';
import { viewChart } from './primitives';
import {
  acceptsInput,
  mergeUpdate,
  validateFrame,
  type Rejection,
  type Update,
} from './protocol';
import { createRuntime } from './runtime';
import { mergeText } from './view/text';

const engine = await createRuntime();
const guests: ReturnType<typeof engine.open>[] = [];
afterEach(() => guests.splice(0).forEach((guest) => guest.dispose()));

const program = (state: string, body: string) =>
  `:::jsx\nfunction Answer() {\n${state}\nreturn <stack>\n<stack>${body}</stack>\n</stack>\n}\n:::`;
/** An answer behind the client's own queue, one edit per `step`. */
function open(state: string, body: string) {
  const guest = engine.open();
  guests.push(guest);
  const programs = compileAnswerUi(program(state, body));
  let accepted = programs
    .map((p) => guest.install(p))
    .at(-1) as Frame;
  let shown = accepted;
  const rejected: InputRejection[] = [];
  const delivery = createFrameDelivery(
    (frame) => (shown = frame),
    (reason) => rejected.push(reason)
  );
  delivery.publish(accepted);
  const items = () => {
    const [node] = shown.nodes;
    if (node.type !== 'view') throw Error('Expected JSX');
    return node.items;
  };
  const field = () => {
    const item = items().find((p) => p.type === 'text');
    if (!item) throw Error('No field');
    return item;
  };
  const place = () => items().indexOf(field());
  let n = 0;
  return {
    guest,
    delivery,
    rejected,
    items,
    field,
    place,
    type(from: string, text: string, more: Partial<TextEdit> = {}) {
      return delivery.enqueue(0, { item: place(), text, from, n: ++n, ...more });
    },
    enter: () => delivery.enqueue(0, { ...viewEnter(place()), n: ++n }),
    /** Send the next edit and give back its answer when called. */
    send() {
      const edit = delivery.take();
      if (!edit) return undefined;
      return () => {
        const reply = guest.inputMessage(accepted.revision, ...edit) as
          | Update
          | Rejection;
        if ('type' in reply) delivery.reject(reply);
        else accepted = mergeUpdate(accepted, reply);
        accepted = delivery.reconcile(accepted, true);
        delivery.publish(accepted);
      };
    },
    all() {
      for (let answer = this.send(); answer; answer = this.send()) answer();
    },
  };
}
const words =
  'const [word, setWord] = useState(""); const [list, setList] = useState([])\nfunction add() { setList(list.concat([word])); setWord("") }';
const field =
  '<input type="text" label="Spice" value={word} maxLength={8} onChange={setWord} onEnter={add} /><text>{list.join("|")}</text>';

test('a text field reaches the page as plain data and its text reaches the handler', () => {
  const a = open(words, field);
  expect(a.field()).toEqual({
    tag: 'input',
    depth: 1,
    type: 'text',
    label: 'Spice',
    text: '',
    maxLength: 8,
    change: true,
    enter: true,
  });
  a.type('', 'cumin');
  a.enter();
  a.all();
  expect(a.field().text).toBe('');
  expect(a.items().at(-1)?.text).toBe('cumin');
  // The public helpers carry only the place and the text.
  expect(viewText(1, 'mace')).toEqual({ item: 1, text: 'mace' });
  expect(viewEnter(1)).toEqual({ item: 1, enter: true });
});

test('formatting a full text field in a metric preserves the edit and clips only the display', () => {
  const a = open(
    'const [word, setWord] = useState("")',
    '<input type="text" label="Word" value={word} onChange={setWord} />' +
    '<metric label="Quoted" value={"[" + word + "]"} />'
  );
  const word = 'x'.repeat(1021) + '📐y';
  a.type('', word);
  a.all();
  expect(a.rejected).toEqual([]);
  expect(a.field().text).toBe(word);
  expect(a.items().at(-1)?.text).toBe('[' + 'x'.repeat(1021) + '…');
});

test('typed text is only ever a string in the guest', () => {
  const a = open(words, field.replace('maxLength={8} ', ''));
  const text = `"),(()=>{throw 1})(),("\\u0041\`\${1}</script>{word}\u200d😀`;
  a.type('', text);
  a.enter();
  a.all();
  expect(a.items().at(-1)?.text).toBe(text);
  expect(a.rejected).toEqual([]);
});

test('the guest takes no text a field would not', () => {
  const a = open(
    words + '\nconst [on, setOn] = useState(true)',
    field +
      '<input type="text" label="Off" value="" disabled onChange={setWord} /><input type="checkbox" label="On" checked={on} onChange={setOn} />'
  );
  const node = { type: 'view' as const, items: a.items() };
  const at = a.place();
  const off = a.items().findIndex((p) => p.label === 'Off');
  const on = a.items().findIndex((p) => p.type === 'checkbox');
  expect(acceptsInput(node, viewText(at, 'a'.repeat(8)))).toBe(true);
  const refused: unknown[] = [
    viewText(at, 'a'.repeat(9)),
    { item: at, text: 'a\nb' },
    { item: at, text: 'a\0b' },
    { item: at, text: '\ud83d' },
    { item: at, text: 4 },
    { item: at },
    viewText(off, 'a'),
    viewText(on, 'a'),
    viewEnter(off),
    viewEnter(on),
    viewText(99, 'a'),
    viewText(-1, 'a'),
    { item: '1', text: 'a' },
    viewChange(at, 3),
    null,
    'a',
  ];
  for (const edit of refused)
    expect(acceptsInput(node, edit as TextEdit), JSON.stringify(edit)).toBe(false);
});

test('a text of the state limit goes through, and none longer', () => {
  const a = open(
    'const [note, setNote] = useState("")',
    '<input type="text" label="Note" value={note} onChange={setNote} /><text>{note.length}</text>'
  );
  a.type('', 'é'.repeat(3000));
  a.all();
  expect(a.field().text).toBe('é'.repeat(1024));
  expect(a.items().at(-1)?.text).toBe('1024');
  expect(a.rejected).toEqual([]);
});

test('what an answer puts in a field that no field could hold does not end it', () => {
  const type = (state: string, change: string, from: string, text: string) => {
    const a = open(
      `const [note, setNote] = useState(${state})`,
      `<input type="text" label="Note" value={note} onChange={${change}} />`
    );
    expect(a.field().text).toBe(from);
    a.type(from, text);
    a.all();
    return a.field().text;
  };
  expect(type('"a\\tb"', 'setNote', 'a b', 'a bc')).toBe('a bc');
  expect(type('"a\\u2028b"', 'setNote', 'a b', 'a bc')).toBe('a bc');
  // Half an emoji, as a program that counts by code units leaves it.
  const cut = 't => setNote(t.slice(0, 3))';
  expect(type('"ab😀".slice(0, 3)', cut, 'ab ', 'xab ')).toBe('xab');
});

test('slips with one meaning do not cost the answer', () => {
  const a = open(
    'const [note, setNote] = useState("oak")',
    `<input label="Plain" value={note} onChange={setNote} />
     <input type="text" label="Extra" value={null} min={0} step={1} maxLength={5000} placeholder="Such as elm" autoComplete="off" autoFocus onChange={setNote} />
     <input type="text" label="Lines" value={"a\\nb"} onChange={setNote} />
     <input type="text" label="Digits" value={12} onChange={setNote} />`
  );
  expect(a.items().slice(1)).toEqual([
    { tag: 'input', depth: 1, type: 'text', label: 'Plain', text: 'oak', change: true },
    { tag: 'input', depth: 1, type: 'text', label: 'Extra', text: '', maxLength: 1024, change: true },
    { tag: 'input', depth: 1, type: 'text', label: 'Lines', text: 'a b', change: true },
    { tag: 'input', depth: 1, type: 'text', label: 'Digits', text: '12', change: true },
  ]);
});

test('a frame has the text of a text field and of nothing else', () => {
  const frame = (item: object) => ({
    revision: 1,
    nodes: [
      { type: 'view', items: [{ depth: 0, tag: 'input', label: 'X', change: true, ...item }] },
    ],
  });
  expect(() => validateFrame(frame({ type: 'text', text: 'a' }))).not.toThrow();
  for (const item of [
    { type: 'text' },
    { type: 'text', text: 'a'.repeat(1025) },
    { type: 'text', text: 'a', value: 1 },
    { type: 'text', text: 'a', checked: true },
    { type: 'text', text: 'a', maxLength: 0 },
    { type: 'text', text: 'a', change: undefined },
    { type: 'number', value: 1, min: 0, max: 2, text: 'a' },
    { type: 'number', value: 1, min: 0, max: 2, maxLength: 3 },
    { type: 'checkbox', checked: true, enter: true },
  ])
    expect(() => validateFrame(frame(item)), JSON.stringify(item)).toThrow();
});

test('Enter also works in a number field', () => {
  const guest = engine.open();
  guests.push(guest);
  const frame = guest.install(
    compileAnswerUi(
      program(
        'const [n, setN] = useState(3); const [said, setSaid] = useState("")',
        '<input type="number" label="Legs" value={n} onChange={setN} onEnter={(v) => setSaid("Took " + v)} /><text>{said}</text>'
      )
    )[0]
  );
  guest.input(1, 0, viewChange(1, 8));
  const { nodes } = guest.input(1, 0, viewEnter(1));
  expect(frame.nodes[0]).toMatchObject({ items: [{}, { enter: true }, {}] });
  expect(nodes[0]).toMatchObject({ items: [{}, {}, { text: 'Took 8' }] });
});

test('a frame says which edit of a field it answers', () => {
  const a = open(words, field);
  expect(a.field().heard).toBeUndefined();
  a.type('', 'c');
  const first = a.send();
  a.type('c', 'cl');
  a.type('cl', 'clo');
  first?.();
  // More was typed since. This frame is not for the page.
  expect(a.field().text).toBe('');
  expect(a.delivery.take()).toEqual([
    0,
    { item: a.place(), text: 'clo', from: 'c', n: 3 },
  ]);
});

test('what is typed before Enter is answered goes after what Enter did', () => {
  const a = open(words, field);
  a.type('', 'cumin');
  a.enter();
  const text = a.send();
  a.type('cumin', 'cumind');
  text?.();
  const entered = a.send();
  a.type('cumind', 'cumindi');
  a.type('cumindi', 'cumindil');
  // Longer than the field allows, but not once Enter has cleared it.
  a.type('cumindil', 'cumindill');
  entered?.();
  a.all();
  expect(a.items().at(-1)?.text).toBe('cumin');
  expect(a.field()).toMatchObject({ text: 'dill', heard: 6 });
});

test('a handler that rewrites the text keeps what was typed meanwhile', () => {
  const a = open(
    'const [word, setWord] = useState("")',
    '<input type="text" label="Code" value={word} onChange={t => setWord(t.toUpperCase())} />'
  );
  a.type('', 'ab');
  const answer = a.send();
  a.type('ab', 'acb');
  answer?.();
  a.all();
  expect(a.field().text).toBe('ACB');
});

test('a refused text is no base for the next one, and Enter does not act on it', () => {
  const a = open(
    'const [at, setAt] = useState("5"); const [sent, setSent] = useState([])',
    '<input type="text" label="Place" value={at} onChange={setAt} onEnter={() => setSent(sent.concat([at]))} /><svg width={90} height={9} label="S"><circle cx={Number(at)} cy={4} r={3} fill="ink" /></svg><text>{sent.join("|")}</text>'
  );
  a.type('5', 'x');
  a.all();
  expect(a.rejected).toHaveLength(1);
  // Not answered: the person may still be on the way to something that works.
  expect(a.field()).toMatchObject({ text: '5' });
  expect(a.field().heard).toBeUndefined();
  a.type('x', 'x7');
  a.type('x7', '7');
  a.all();
  expect(a.field()).toMatchObject({ text: '7', heard: 3 });
  // Enter on one that does not work gives back the last that does.
  a.type('7', 'z', { final: true });
  a.enter();
  a.all();
  expect(a.field()).toMatchObject({ text: '7', heard: 5 });
  expect(a.rejected).toHaveLength(2);
  expect(a.items().at(-1)?.text).toBe('');
});

test('an edit that has to be sent again keeps what was typed since', () => {
  const a = open(words, field);
  const edit = { item: a.place(), text: 'a', from: '' };
  a.delivery.enqueue(0, edit);
  const lost = a.delivery.take();
  a.delivery.enqueue(0, { ...edit, text: 'ab', from: 'a' });
  if (lost) a.delivery.retry(lost);
  a.all();
  expect(a.field().text).toBe('ab');
});

test('edits of a field follow it to its new place', () => {
  const a = open(
    words,
    '{list.length > 0 && <text>Some</text>}' + field
  );
  a.type('', 'one');
  a.enter();
  const text = a.send();
  text?.();
  const entered = a.send();
  a.type('one', 'one2');
  entered?.();
  a.all();
  expect(a.place()).toBe(2);
  expect(a.field().text).toBe('2');
});

test('a key pressed before the page drew that the field moved still reaches it', () => {
  const a = open(
    words,
    '{list.length > 0 && <input type="text" label="First" value={list[0]} onChange={() => 0} />}' + field
  );
  a.type('', 'one');
  a.enter();
  a.all();
  // Its old place holds another field by now.
  expect(a.place()).toBe(1);
  const spice = () => a.items().find((p) => p.label === 'Spice')?.text;
  a.delivery.enqueue(0, { item: 1, label: 'Spice', text: 'one2', from: 'one' });
  a.all();
  expect(spice()).toBe('2');
  // No field had that name: it goes nowhere.
  expect(a.delivery.enqueue(0, { item: 1, label: 'Gone', text: 'x' })).toBe(false);
  a.all();
  expect(spice()).toBe('2');
});

test('a key pressed in a field that is gone does not go to the one beside it', () => {
  const a = open(
    'const [names, setNames] = useState(["ash", "elm"])',
    `{names.map((name, i) => <row><input type="text" label={"Tree " + (i + 1)} value={name} onChange={t => setNames(names.map((x, k) => k === i ? t : x))} />
     <button onPress={() => setNames(names.filter((x, k) => k !== i))}>{"Drop " + (i + 1)}</button></row>)}`
  );
  const second = a.items().findIndex((p) => p.label === 'Tree 2');
  a.delivery.enqueue(0, second + 2);
  a.all();
  expect(a.items().filter((p) => p.type === 'text')).toMatchObject([{ text: 'ash' }]);
  const late = { item: second, label: 'Tree 2', text: 'elms', from: 'elm' };
  expect(a.delivery.enqueue(0, late)).toBe(false);
});

describe('a control whose label changes with the answer', () => {
  /** Send one edit, put more in the queue behind it, and let them all through. */
  const run = (
    state: string,
    body: string,
    first: (a: ReturnType<typeof open>) => InputValue,
    ...more: ((a: ReturnType<typeof open>) => InputValue)[]
  ) => {
    const a = open(state, body);
    a.delivery.enqueue(0, first(a));
    const answer = a.send();
    for (const edit of more) a.delivery.enqueue(0, edit(a));
    answer?.();
    a.all();
    return a;
  };
  const at = (a: ReturnType<typeof open>, tag: string, n = 0) =>
    a.items().flatMap((p, i) => (p.tag === tag ? [i] : []))[n];
  const change = (tag: string, value: number, n = 0) => (a: ReturnType<typeof open>) =>
    viewChange(at(a, tag, n), value);
  const press = (n = 0) => (a: ReturnType<typeof open>) => at(a, 'button', n) + 1;
  const text = (from: string, text: string, n = 0, more: Partial<TextEdit> = {}) =>
    (a: ReturnType<typeof open>): TextEdit => {
      const item = at(a, 'input', n);
      return { item, label: a.items()[item].label, from, text, ...more };
    };
  const enter = (a: ReturnType<typeof open>): TextEdit => ({
    item: at(a, 'input'),
    label: a.items()[at(a, 'input')].label,
    enter: true,
  });
  const stateOf = (a: ReturnType<typeof open>) => a.guest.checkpoint().state;

  test('keeps its queued text, Enter, range, choice, press and drag', () => {
    const named = 'const [w, setW] = useState(""); const [log, setLog] = useState([])';
    const typed = run(
      named,
      '<input type="text" label={"Hi " + w} value={w} onChange={setW} onEnter={() => setLog(log.concat([w]))} />',
      text('', 'a'),
      text('a', 'ab'),
      enter
    );
    expect(stateOf(typed)).toEqual(['ab', ['ab']]);
    const level = '{x < 5 ? "Low level" : "High level"}';
    const range = run(
      'const [x, setX] = useState(0)',
      `<input type="range" label=${level} min={0} max={9} value={x} onChange={setX} />`,
      change('input', 6),
      change('input', 8)
    );
    expect(stateOf(range)).toEqual([8]);
    const select = run(
      'const [x, setX] = useState("a")',
      '<select label={"Now " + x} options={["a", "b", "c"]} value={x} onChange={setX} />',
      change('select', 1),
      change('select', 2)
    );
    expect(stateOf(select)).toEqual(['c']);
    const button = run(
      'const [on, setOn] = useState(false); const [n, setN] = useState(0)',
      '<button onPress={() => { setOn(!on); setN(n + 1) }}>{"Add to " + n}</button>',
      press(),
      press()
    );
    expect(stateOf(button)).toEqual([false, 2]);
    const chart = run(
      'const [list, setList] = useState([1, 2])',
      '<chart kind="bar" label={list[0] > 3 ? "Too much" : "Not much"} labels={["a", "b"]} values={list} min={0} max={9} onChange={(i, v, all) => setList(all)} />',
      () => viewChart(1, 0, 5),
      () => viewChart(1, 1, 7)
    );
    expect(stateOf(chart)).toEqual([[5, 7]]);
    for (const a of [typed, range, select, button, chart]) expect(a.rejected).toEqual([]);
  });
  test('is known by what the person set in it when no word stays', () => {
    const typed = run(
      'const [w, setW] = useState("")',
      '<input type="text" label={w ? "Nice" : "Type here"} value={w} onChange={(t) => setW(t.toUpperCase())} />',
      text('', 'A'),
      text('A', 'Ab')
    );
    expect(stateOf(typed)).toEqual(['AB']);
    const range = run(
      'const [x, setX] = useState(0)',
      '<input type="range" label={x < 5 ? "Low" : "High"} min={0} max={9} value={x} onChange={setX} />',
      change('input', 6),
      change('input', 8)
    );
    expect(stateOf(range)).toEqual([8]);
  });
  test('is told from another field that appears at the same time', () => {
    const fields = (extra: string) =>
      `{w.length > 0 && <input type="text" label=${extra} value={z} onChange={setZ} />}<input type="text" label={"Hi " + w} value={w} onChange={setW} />`;
    for (const extra of ['"Extra"', '{"Also " + w}']) {
      const a = run(
        'const [w, setW] = useState(""); const [z, setZ] = useState("")',
        fields(extra),
        text('', 'a'),
        text('a', 'ab')
      );
      expect(stateOf(a)).toEqual(['ab', '']);
    }
  });
  test('loses its edits when it is gone or cannot be told from another', () => {
    const two =
      'const [w, setW] = useState("a"); const [z, setZ] = useState("b"); const [on, setOn] = useState(true)';
    const field = (label: string, name: string) =>
      `<input type="text" label="${label}" value={${name}} onChange={set${name.toUpperCase()}} />`;
    const off = '<button onPress={() => setOn(false)}>Off</button>';
    // The other field was there before.
    const known = run(two, `{on && ${field('First', 'w')}}${field('Second', 'z')}${off}`, press(), text('a', 'ax'));
    expect(stateOf(known)).toEqual(['a', 'b', false]);
    // Either of the two could have become the one that is left.
    const which = run(
      two,
      `{on ? <stack>${field('Oak', 'w')}${field('Elm', 'z')}</stack> : <stack>${field('Fir', 'z')}</stack>}${off}`,
      press(),
      text('a', 'ax')
    );
    expect(stateOf(which)).toEqual(['a', 'b', false]);
    // Another kind of control.
    const kind = run(
      'const [n, setN] = useState(3); const [on, setOn] = useState(true)',
      `{on ? <input type="range" label="Low" min={0} max={9} value={n} onChange={setN} /> : <input type="number" label="High" min={0} max={9} value={n} onChange={setN} />}${off}`,
      press(),
      change('input', 7)
    );
    expect(stateOf(kind)).toEqual([3, false]);
    // The next question of a quiz, and its answers.
    const quiz = 'const [q, setQ] = useState(0); const [a, setA] = useState(""); const [b, setB] = useState(""); const [said, setSaid] = useState([])';
    const asked = run(
      quiz,
      '{q === 0 ? <input type="text" label="River" value={a} onChange={setA} onEnter={() => setQ(1)} /> : <input type="text" label="Lake" value={b} onChange={setB} />}',
      enter,
      text('', 'x')
    );
    expect(stateOf(asked)).toEqual([1, '', '', []]);
    const twice = run(
      quiz,
      '{[["Red fox", "Blue jay"], ["Red panda", "Blue whale"], ["A", "B"]][q].map((name) => <button onPress={() => { setSaid(said.concat([name])); setQ(q + 1) }}>{name}</button>)}',
      press(),
      press()
    );
    expect(stateOf(twice)).toEqual([1, '', '', ['Red fox']]);
    for (const a of [known, which, kind, asked, twice])
      expect(a.rejected).toMatchObject([{ code: 'stale-input' }]);
  });
  test('is known by its last edit, whatever became of the text and the label', () => {
    // No word stays, and the handler or the person left another text.
    for (const [set, label] of [
      ['t.toUpperCase()', '{w ? "Nice" : "Type here"}'],
      ['t', '{w.length > 1 ? "Fine" : "Go on"}'],
    ])
      expect(
        stateOf(
          run(
            'const [w, setW] = useState(""); const [z, setZ] = useState("")',
            `<input type="text" label=${label} value={w} onChange={(t) => setW(${set})} />{w.length > 0 && <text>Go</text>}<input type="text" label={z ? "Nice" : "Other"} value={z} onChange={setZ} />`,
            text('', 'ab'),
            text('ab', 'abc')
          )
        )[0]
      ).toMatch(/^abc$/i);
    const cleared = open(
      'const [w, setW] = useState("a")',
      '<input type="text" label={w ? "Good" : "Enter one"} value={w} onChange={setW} />'
    );
    // Several labels pass before the page draws again.
    const typed = [text('a', ''), text('', 'b'), text('b', ''), text('', 'c'), text('c', 'cd')].map((edit) => edit(cleared));
    cleared.delivery.enqueue(0, typed[0]);
    for (const edit of typed.slice(1)) {
      const answer = cleared.send();
      cleared.delivery.enqueue(0, edit);
      answer?.();
    }
    cleared.all();
    expect(cleared.field().text).toBe('cd');
    expect(cleared.rejected).toEqual([]);
  });
  test('is told from another field that takes the same label', () => {
    const a = run(
      'const [w, setW] = useState(""); const [z, setZ] = useState("b")',
      '<input type="text" label={w ? "Good" : "First"} value={w} onChange={setW} /><input type="text" label={z ? "Good" : "Second"} value={z} onChange={setZ} />',
      text('', 'a'),
      text('a', 'ab'),
      text('b', 'bc', 1)
    );
    expect(stateOf(a)).toEqual(['ab', 'bc']);
  });
  test('does not pass its edits on to a control that does something else', () => {
    // Pressed twice in a row, before the page shows the other button.
    const pages = run(
      'const [p, setP] = useState(0)',
      '{p === 0 ? <button onPress={() => setP(1)}>Next page</button> : <button onPress={() => setP(0)}>Previous page</button>}',
      press(),
      press()
    );
    expect(stateOf(pages)).toEqual([1]);
    const units = (control: string) =>
      run(
        'const [u, setU] = useState("km"); const [k, setK] = useState(5); const [m, setM] = useState(3)',
        `${control}<button onPress={() => setU("miles")}>Miles</button>`,
        press(),
        change('input', 9)
      );
    const range = (label: string, name: string) =>
      `<input type="range" label=${label} min={0} max={9} value={${name}} onChange={set${name.toUpperCase()}} />`;
    const two = units(`{u === "km" ? ${range('"Distance in km"', 'k')} : ${range('"Distance in miles"', 'm')}}`);
    expect(stateOf(two)).toEqual(['miles', 5, 3]);
    for (const a of [pages, two]) expect(a.rejected).toMatchObject([{ code: 'stale-input' }]);
    // The same one with another word in its label.
    const one = units(range('{"Distance in " + u}', 'k'));
    expect(stateOf(one)).toEqual(['miles', 9, 3]);
  });
  test('gets a key that was pressed before the page drew the new label', () => {
    const a = open(
      'const [w, setW] = useState("")',
      '<input type="text" label={"Hi " + w} value={w} onChange={setW} />'
    );
    const early = text('a', 'ab')(a);
    a.delivery.enqueue(0, text('', 'a')(a));
    a.all();
    expect(a.delivery.enqueue(0, early)).toBe(true);
    a.all();
    expect(a.field().text).toBe('ab');
  });
});

describe('leaving a field or Enter while its last edit is being answered', () => {
  const log = (then: string) =>
    `const [w, setW] = useState(""); const [log, setLog] = useState([])\nfunction take(t) { setLog(log.concat([t])); setW(${then}) }`;
  const field =
    '<input type="text" label="Letter" value={w} maxLength={3} onChange={take} onEnter={() => setLog(log.concat(["ENTER"]))} />';
  test.each(['""', 't', 't.toUpperCase()'])(
    'runs onChange once when the handler sets %s',
    (then) => {
      const a = open(log(then), field);
      a.type('', 'a');
      const answer = a.send();
      a.type('a', 'a', { final: true, n: 1 });
      a.enter();
      answer?.();
      a.all();
      expect(a.guest.checkpoint().state[1]).toEqual(['a', 'ENTER']);
      // The page hears that all of it is answered.
      expect(a.field().heard).toBe(3);
      const late = open(log(then), field);
      late.type('', 'a');
      const last = late.send();
      late.type('a', 'a', { final: true, n: 1 });
      last?.();
      expect(late.delivery.take()).toBeUndefined();
      expect(late.field()).toMatchObject({ heard: 1 });
      // Answered, and the page has yet to draw it.
      expect(late.type('a', 'a', { final: true, n: 1 })).toBe(false);
      expect(late.guest.checkpoint().state[1]).toEqual(['a']);
    }
  );
  test('still sends what is new, and what was refused', () => {
    const a = open(log('t'), field);
    a.type('', 'a');
    const answer = a.send();
    a.type('a', 'ab');
    a.type('ab', 'ab', { final: true });
    answer?.();
    a.all();
    expect(a.guest.checkpoint().state).toEqual(['ab', ['a', 'ab']]);
    const b = open(
      'const [at, setAt] = useState("5")',
      '<input type="text" label="Place" value={at} onChange={setAt} /><svg width={90} height={9} label="S"><circle cx={Number(at)} cy={4} r={3} fill="ink" /></svg>'
    );
    b.type('5', 'x');
    const refusal = b.send();
    b.type('x', 'x', { final: true });
    refusal?.();
    b.all();
    expect(b.field()).toMatchObject({ text: '5', heard: 2 });
    expect(b.rejected).toHaveLength(1);
  });
  test('answers also a letter that was typed and taken back before it was sent', () => {
    const a = open(
      'const [w, setW] = useState("")',
      '<input type="text" label="Word" value={w} onChange={setW} /><button onPress={() => setW("any")}>Any</button>'
    );
    a.type('', 'x');
    a.all();
    // As when a clock steps meanwhile: nothing is taken yet.
    a.type('x', 'xy');
    a.type('xy', 'x');
    expect(a.delivery.take()).toBeUndefined();
    a.delivery.enqueue(0, a.items().findIndex((p) => p.tag === 'button') + 1);
    a.all();
    // Else the field would wait for it and never show the new text.
    expect(a.field()).toMatchObject({ text: 'any', heard: 3 });
  });
  test('never leaves a frame undrawn behind a letter that was taken back', () => {
    const a = open(
      'const [w, setW] = useState(""); const [n, setN] = useState(0)',
      '<input type="text" label="Word" value={w} onChange={setW} /><button onPress={() => setN(n + 1)}>{"More than " + n}</button>'
    );
    a.delivery.enqueue(0, a.items().findIndex((p) => p.tag === 'button') + 1);
    const answer = a.send();
    a.type('', 'x');
    answer?.();
    // The worker was lost with that letter, and nothing is on its way.
    const lost = a.delivery.take();
    if (lost) a.delivery.retry(lost);
    a.type('x', '');
    a.all();
    expect(a.items().at(-1)?.text).toBe('More than 1');
  });
  test('tells a number field once', () => {
    const a = open(
      'const [n, setN] = useState(3); const [log, setLog] = useState([])\nfunction take(v) { setLog(log.concat([v])); setN(v) }',
      '<input type="number" label="Legs" value={n} onChange={take} onEnter={() => setLog(log.concat([0]))} />'
    );
    const say = (n: number) => a.delivery.enqueue(0, viewChange(1, n));
    say(8);
    const answer = a.send();
    say(8);
    a.delivery.enqueue(0, viewEnter(1));
    answer?.();
    a.all();
    expect(a.guest.checkpoint().state).toEqual([8, [8, 0]]);
    // Typed over and back again there is nothing new either.
    say(9);
    const next = a.send();
    say(99);
    say(9);
    next?.();
    a.all();
    expect(a.guest.checkpoint().state).toEqual([9, [8, 0, 9]]);
  });
});

test('what follows a refused text is all the person\'s own', () => {
  const a = open(
    'const [at, setAt] = useState("5")',
    '<input type="text" label="Place" value={at} onChange={setAt} /><svg width={90} height={9} label="S"><circle cx={Number(at)} cy={4} r={3} fill="ink" /></svg>'
  );
  a.type('5', '5e');
  a.all();
  expect(a.rejected).toHaveLength(1);
  a.type('5e', '5e0');
  a.all();
  expect(a.field().text).toBe('5e0');
});

test('restores a field with its text', () => {
  const a = open(words, field);
  a.type('', 'sage');
  a.all();
  const again = engine.open();
  guests.push(again);
  const { nodes } = again.restore(
    a.guest.checkpoint(),
    compileAnswerUi(program(words, field))
  );
  expect(nodes[0]).toMatchObject({ items: [{}, { text: 'sage' }, {}] });
});

test('merges what was typed into what the field became', () => {
  const merge = (...args: [string, string, string, number?]) =>
    mergeText(args[0], args[1], args[2], args[3] ?? 99).text;
  expect(merge('ab', 'abc', 'ab')).toBe('abc');
  expect(merge('ab', 'abc', '')).toBe('c');
  expect(merge('ab', 'a', '')).toBe('');
  expect(merge('ab', 'abc', 'AB')).toBe('ABc');
  expect(merge('ab', 'abc', 'ab!')).toBe('abc!');
  expect(merge('ab', 'xab', '(ab)')).toBe('x(ab)');
  expect(merge('ab', 'z', 'AB')).toBe('z');
  expect(merge('ab', 'z', '')).toBe('z');
  expect(merge('ab', 'aXb', '😀')).toBe('X😀');
  expect(merge('abc', 'aXc', '😀c')).toBe('Xc');
  expect(merge('ab', 'b', '😀')).toBe('');
});

test('a limit cuts what was added, never half a character, and keeps the rest', () => {
  const family = '👩‍👩‍👧';
  expect(mergeText('ab', 'aXYZb', 'ab', 4)).toEqual({ text: 'aXYb', caret: 3 });
  expect(mergeText('', 'ab' + family, '', 6).text).toBe('ab');
  expect(mergeText('', family, '', family.length).text).toBe(family);
  expect(mergeText('', 'abe\u0301', '', 3).text).toBe('ab');
  expect(mergeText('e', 'e\u0301', 'e', 1).text).toBe('e');
  // Both start with the same half.
  expect(mergeText('😀', '😁', '😀', 2).text).toBe('😁');
  // One the program made too long can still be shortened.
  expect(mergeText('abcdef', 'abcde', 'abcdef', 3).text).toBe('abcde');
  expect(mergeText('abcdef', 'abcdefg', 'abcdef', 3).text).toBe('abcdef');
  // Pasted line breaks and other controls become spaces.
  expect(mergeText('', 'a\r\nb\tc\u2028d', '', 99).text).toBe('a b c d');
});
