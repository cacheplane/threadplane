import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { connect } from './client';
import { checkMessage, compileAnswerUi, createCompiler } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { createGuests, type Request } from './guests';
import { viewChange, viewKey } from './primitives';
import { validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const wrap = (setup: string, body: string) =>
  `:::jsx\nfunction Answer(){\n${setup}\nreturn <stack>\n${body}\n</stack>}\n:::`;
function open(setup: string, body: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(wrap(setup, body));
  const frame = programs.map((p) => guest.install(p)).at(-1);
  if (!frame) throw Error('No frame');
  return { guest, programs, frame };
}
const item = (frame: { nodes: unknown[] }, n: number, i = 0) =>
  (frame.nodes[n] as { items: Record<string, unknown>[] }).items[i];

const budget = [
  'const [total,setTotal]=useState(480000); const [share,setShare]=useState(90000)',
  `<input type="range" label="Total" min={0} max={2000000} step={0.25} value={total} onChange={setTotal}/>
<input type="range" label="Share" min={0} max={total} value={share} display={share.toLocaleString("en-US",{style:"currency",currency:"USD"})} onChange={setShare}/>
<metric label="Left" value={total-share}/>`,
] as const;

test('a limit that passes a dependent value moves that value and every formula', () => {
  const { guest, programs, frame } = open(...budget);
  const after = guest.input(3, 0, viewChange(0, 60000.25));
  expect(item(frame, 1)).toMatchObject({ value: 90000, display: '$90,000.00' });
  expect(item(after, 1)).toMatchObject({ value: 60000.25, max: 60000.25 });
  expect(item(after, 2)).toMatchObject({ text: '0' });
  // The move went through the control's own handler, so replay agrees.
  const copy = engine.open();
  expect(copy.restore(guest.checkpoint(), programs)).toEqual(after);
  // Down to a range with one place to be, and back.
  expect(item(guest.input(3, 0, viewChange(0, 0)), 1)).toMatchObject({
    min: 0,
    max: 0,
    value: 0,
  });
  // As long as the same control is in use, what it pushed comes back.
  expect(item(guest.input(3, 0, viewChange(0, 500)), 1)).toMatchObject({
    max: 500,
    value: 500,
  });
  guest.dispose();
  copy.dispose();
});

test('a control that will not move keeps its value inside a wider range', () => {
  const { guest } = open(
    'const [a,setA]=useState(5); const [b]=useState(4)',
    `<input type="range" label="A" min={0} max={9} value={a} onChange={setA}/>
<input type="range" label="B" min={0} max={a} value={b} onChange={()=>1}/>`
  );
  expect(item(guest.input(2, 0, viewChange(0, 1)), 1)).toMatchObject({
    value: 4,
    max: 4,
  });
  guest.dispose();
});

test.each([
  ['a coordinate off the page', '<svg width={9} height={9} label="S"><circle cx={n===3?99999:4} cy={1} r={1} fill="ink"/></svg>'],
  ['an exception', '<text>{[1,2,3][n].toFixed(1)}</text>'],
  ['a loop past its deadline', '<text>{n===3 ? Array.from({length:512},()=>Array.from({length:512},()=>Array.from({length:512},(_,i)=>i).length)).length : 0}</text>'],
  ['an empty label', '<metric label={n===3?"":"M"} value={n}/>'],
])('%s undoes the edit and the answer goes on', (_, part) => {
  const { guest } = open(
    'const [n,setN]=useState(1)',
    `<input type="range" label="N" min={0} max={9} value={n} onChange={setN}/>\n${part}`
  );
  const before = guest.checkpoint();
  expect(guest.inputMessage(2, 0, viewChange(0, 3))).toEqual({
    type: 'rejected',
    revision: 2,
    index: 0,
  });
  expect(guest.checkpoint()).toEqual(before);
  expect(item(guest.input(2, 0, viewChange(0, 2)), 0)).toMatchObject({ value: 2 });
  guest.dispose();
});

describe('a clock that leads somewhere bad', () => {
  afterEach(() => void vi.useRealTimers());
  /** The real client and guests. Only the thread between them is missing. */
  function play(setup: string, body: string) {
    vi.useFakeTimers();
    const guests = createGuests(engine);
    const sent: string[] = [];
    const stops = vi.fn();
    const failed = vi.fn();
    let count = 0;
    let frame: Frame = { revision: 0, nodes: [] };
    const session = connect(
      () => {
        const id = ++count;
        const worker = {
          onmessage: null as ((event: { data: unknown }) => void) | null,
          postMessage(request: Request) {
            sent.push(request.type);
            const data = structuredClone(guests.run(id, request));
            setTimeout(() => worker.onmessage?.({ data }), 10);
          },
          terminate: () => void guests.run(id, { type: 'close' }),
        };
        return worker as unknown as Worker;
      },
      (next) => (frame = next),
      failed,
      { onInputRejected: ({ code }) => stops(code) }
    );
    compileAnswerUi(wrap(setup, body)).forEach(session.install);
    const pass = (ms = 1000) => void vi.advanceTimersByTime(ms);
    pass(100);
    const find = (name: string) => {
      for (const [index, node] of frame.nodes.entries())
        if (node.type === 'view')
          for (const [at, p] of node.items.entries())
            if ((p.label ?? p.text) === name) return [index, at] as const;
      throw Error('No ' + name);
    };
    return {
      session,
      sent,
      pass,
      told: () => stops.mock.calls.map(([code]) => code),
      text: () =>
        frame.nodes.flatMap((n) => (n.type === 'view' ? n.items : [])).at(-1)?.text,
      set(name: string, value: number | boolean, wait = 1000) {
        const [index, at] = find(name);
        session.input(index, viewChange(at, value));
        pass(wait);
      },
      press(name: string, wait = 1000) {
        const [index, at] = find(name);
        session.input(index, at + 1);
        pass(wait);
      },
      key(name: string, key: string) {
        const [index, at] = find(name);
        session.input(index, viewKey(at, key));
        pass();
      },
      end() {
        expect(failed).not.toHaveBeenCalled();
        session.dispose();
      },
    };
  }
  const x = 'const [x,setX]=useState(5);';
  const slider = '<input type="range" label="X" min={0} max={9} value={x} onChange={setX}/>';
  const film = 'const [t,setT]=useState(0); useEffect(()=>clock.every(200,()=>setT(n=>n+1)),[]);';
  const stop = 'clock-stopped';

  test('stands still until the next edit, and its stop is told once until it steps again', () => {
    const h = play(
      x + film + 'const [n,setN]=useState(0)',
      `${slider}
<button onPress={()=>setN(n+1)}>More</button>
<button onPress={()=>setT(0)}>Again</button>
<text>{[1,2,3][t].toFixed(0)}</text>`
    );
    h.pass();
    expect(h.told()).toEqual([stop]);
    const ticks = h.sent.length;
    h.pass();
    expect(h.sent).toHaveLength(ticks);
    // It tries again after each of these, and gets no further.
    for (const value of [1, 2, 3, 4]) h.set('X', value);
    for (let i = 0; i < 3; i++) h.press('More');
    expect(h.sent.length).toBeGreaterThan(ticks + 7);
    expect(h.told()).toEqual([stop]);
    h.press('Again', 100);
    expect(h.text()).toBe('1');
    h.pass();
    expect(h.text()).toBe('3');
    expect(h.told()).toEqual([stop, stop]);
    h.end();
  });

  test('is not started again by a key that moves nothing', () => {
    const h = play(
      'const [p,setP]=useState(50);' + film,
      `<svg width={99} height={9} label="S"><circle cx={Math.min(50, p)} cy={5} r={1} label="H" onDrag={a=>setP(a)}/></svg>
<text>{[1][t].toFixed(0)}</text>`
    );
    h.pass();
    const ticks = () => h.sent.filter((type) => type === 'tick').length;
    const before = ticks();
    h.key('H', 'ArrowRight');
    expect(h.sent.at(-1)).toBe('input');
    expect(ticks()).toBe(before);
    h.key('H', 'ArrowLeft');
    expect(ticks()).toBe(before + 1);
    expect(h.told()).toEqual([stop]);
    h.end();
  });

  test('is told each time its button is pressed, whether or not that starts it over', () => {
    const film = (press: string, seed = false) =>
      play(
        `${x} const [on,setOn]=useState(${seed}); const [t,setT]=useState(0); const [n,setN]=useState(0);
useEffect(()=>{if(!on)return; return clock.every(200,()=>setT(n=>n+1))},[on])`,
        `${slider}
<button onPress={()=>setN(n+1)}>More</button>
{on && <text>Running</text>}
${press}
<text>{[1][t].toFixed(0)}</text>`
      );
    const play1 = film('<button onPress={()=>setOn(true)}>{on ? "Playing" : "Play"}</button>');
    play1.press('Play');
    expect(play1.told()).toEqual([stop]);
    play1.press('Playing');
    play1.press('Playing');
    expect(play1.told()).toEqual([stop, stop, stop]);
    play1.press('More');
    play1.set('X', 1);
    expect(play1.told()).toHaveLength(3);
    play1.end();
    // This one began by itself, so only its next start tells whose it is.
    const both = film('<input type="checkbox" label="Run" checked={on} onChange={setOn}/>', true);
    both.pass();
    expect(both.told()).toEqual([stop]);
    both.set('Run', false);
    expect(both.told()).toHaveLength(1);
    both.set('Run', true);
    expect(both.told()).toHaveLength(2);
    both.end();
  });

  test('leaves other clocks running, and is not told again after a pause of the block', () => {
    // The clock that began first is not the first one of a new guest.
    const h = play(
      `const [on,setOn]=useState(false); const [a,setA]=useState(0); const [b,setB]=useState(0);
useEffect(()=>{if(!on)return; return clock.every(200,()=>setA(n=>n+1))},[on]); useEffect(()=>clock.every(500,()=>setB(n=>n+1)),[])`,
      `<button onPress={()=>setOn(true)}>Play</button>
<text>{[1][a].toFixed(0)+" "+b}</text>`
    );
    h.press('Play');
    expect(h.told()).toEqual([stop]);
    const seconds = () => Number(h.text()?.split(' ')[1]);
    for (let i = 0; i < 3; i++) {
      const before = seconds();
      h.session.suspend();
      h.pass();
      h.session.resume();
      h.pass(1200);
      expect(seconds()).toBeGreaterThan(before);
    }
    expect(h.sent.filter((type) => type === 'restore')).toHaveLength(3);
    expect(h.told()).toEqual([stop]);
    h.press('Play');
    expect(h.told()).toEqual([stop, stop]);
    h.end();
  });

  test('is told when the edit waiting behind it is refused, and not when that starts it again', () => {
    for (const [value, codes] of [
      [9, ['constraint', stop]],
      [6, []],
    ] as const) {
      const h = play(
        x + film,
        `${slider}
<text>{[1,2,3][x===9 ? 9 : 0].toFixed(0)+(t < 2 ? 1 : x===6 ? 2 : [1][t].toFixed(0))}</text>`
      );
      // The second tick cannot be drawn. Its reply is still on the way.
      while (h.sent.filter((type) => type === 'tick').length < 2) h.pass(1);
      expect(h.told()).toEqual([]);
      h.set('X', value, 100);
      expect(h.told()).toEqual(codes);
      h.pass();
      expect(h.told()).toEqual(codes);
      h.end();
    }
  });
});

test('a select takes and returns its own words', () => {
  const { guest, frame } = open(
    'const [v,setV]=useState("Two"); const [w,setW]=useState(20)',
    `<select label="A" options={["One","Two"]} value={v} onChange={setV}/>
<select label="B" value={w} onChange={setW}><option value={10}>Ten</option><option value={20}>Twenty</option></select>
<text>{v+" "+(w+1)}</text>`
  );
  expect(item(frame, 0)).toMatchObject({ options: ['One', 'Two'], value: 1 });
  expect(item(frame, 1)).toMatchObject({ options: ['Ten', 'Twenty'], value: 1 });
  guest.input(3, 0, viewChange(0, 0));
  expect(item(guest.input(3, 1, viewChange(0, 0)), 2)).toMatchObject({
    text: 'One 11',
  });
  expect(() => guest.input(3, 0, viewChange(0, 2))).toThrow('Invalid input');
  guest.dispose();
});

test('charts, tables, numbers and loose children become plain data', () => {
  const { guest, frame } = open(
    'const [n,setN]=useState(6.4)',
    `<input type="number" label="N" value={n} step={0.1} onChange={setN}/>
{/* nothing */}
{n > 100 && <text>Big</text>}
{["a","b"].map(x => <text key={x}>{x}</text>)}
<box><chart kind="line" label="C" unit="kg" labels={["x","y"]} series={[["s",[1,n]],["t",[2,3]]]} mark={1}/></box>
<table label="T" columns={["K","V"]} rows={[["n",n],["ok",true]]}/>`
  );
  expect(item(frame, 0)).toMatchObject({ type: 'number', value: 6.4 });
  expect(frame.nodes[1]).toMatchObject({ items: [{ tag: 'stack' }] });
  expect(frame.nodes[2]).toMatchObject({
    items: [{ tag: 'stack' }, { text: 'a' }, { text: 'b' }],
  });
  expect(item(frame, 3, 1)).toMatchObject({
    tag: 'chart',
    series: [
      ['s', [1, 6.4]],
      ['t', [2, 3]],
    ],
    mark: 1,
  });
  expect(item(frame, 4)).toMatchObject({
    head: ['K', 'V'],
    rows: [
      ['n', '6.4'],
      ['ok', 'true'],
    ],
  });
  guest.dispose();
});

test('numbers are written the way a browser writes them', () => {
  const cases: [number, Intl.NumberFormatOptions | undefined][] = [];
  const styles: (Intl.NumberFormatOptions | undefined)[] = [
    undefined,
    { maximumFractionDigits: 0 },
    { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    { style: 'currency', currency: 'USD' },
    { style: 'currency', currency: 'USD', maximumFractionDigits: 0 },
    { style: 'currency', currency: 'JPY' },
    { style: 'currency', currency: 'EUR' },
    { style: 'percent' },
    { style: 'percent', maximumFractionDigits: 1 },
    { style: 'percent', signDisplay: 'exceptZero' },
    { signDisplay: 'always' },
    { useGrouping: false },
    { minimumIntegerDigits: 2 },
    { maximumSignificantDigits: 3 },
    { notation: 'compact' },
    { notation: 'scientific' },
    { notation: 'scientific', maximumSignificantDigits: 2 },
    { notation: 'engineering' },
    { notation: 'engineering', maximumFractionDigits: 1 },
    { style: 'currency', currency: 'USD', notation: 'compact' },
  ];
  for (const value of [0, -0.4, 1.005, 2.5, 12.345, 999.995, 1234.5, -98765.4321, 999999, 12345, 1234567.891, 1e15])
    for (const style of styles) cases.push([value, style]);
  const texts = cases.map(
    ([value, style]) =>
      `<text>{(${value}).toLocaleString("en-US"${
        style ? ',' + JSON.stringify(style).replace(/"(\w+)":/g, '$1:') : ''
      })}</text>`
  );
  for (let i = 0; i < texts.length; i += 30) {
    const { guest, frame } = open('', texts.slice(i, i + 30).join('\n'));
    frame.nodes.forEach((_, n) => {
      const [value, style] = cases[i + n];
      expect(item(frame, n)['text'], JSON.stringify([value, style])).toBe(
        value.toLocaleString('en-US', style).replace(/^-(?=\D*0(\.0*)?%?$)/, '')
      );
    });
    guest.dispose();
  }
});

test('a field never reaches a built-in property', () => {
  const setup =
    'const [n]=useState(1); const rec={a:1}; const list=[1,2]; const fn=(x)=>x';
  for (const read of ['n', 'rec', 'list', 'fn', '"a"', '({constructor:1}).x'])
    for (const name of ['constructor', '__proto__', 'prototype', 'call', 'push']) {
      const expression = `${read}.${name}`;
      let text: unknown = 'refused';
      try {
        const { guest, frame } = open(
          setup,
          `<text>{String(${expression})}</text>`
        );
        text = item(frame, 0)['text'];
        guest.dispose();
      } catch {
        // Refused by the compiler or by the guest.
      }
      expect(['undefined', 'refused'], expression).toContain(text);
      expect(() =>
        compileAnswerUi(wrap(setup, `<text>{${expression}("return 1")()}</text>`))
      ).toThrow();
    }
  for (const whole of ['globalThis', 's.view', 'Math.constructor', 'Array.constructor'])
    expect(() =>
      compileAnswerUi(wrap('', `<text>{String(${whole})}</text>`))
    ).toThrow();
});

test('sorting state gives a new list and leaves state alone', () => {
  const { guest, frame } = open(
    'const [v]=useState([3,1,2])',
    `<text>{[...v].sort((a,b)=>a-b).join("")+v.sort((a,b)=>b-a).join("")+v.join("")}</text>`
  );
  expect(item(frame, 0)).toMatchObject({ text: '123321312' });
  guest.dispose();
});

test('decoration is left out unread, and an unknown handler still fails', () => {
  const { guest, frame } = open(
    '',
    `<svg width={9} height={9} label="S"><rect x={1} y={1} width={5} height={5} fill="paper" stroke="ink" strokeWidth={2} opacity={globalThis} className="x"/></svg>`
  );
  expect(item(frame, 0, 1)).toEqual({
    tag: 'rect',
    depth: 1,
    x: 1,
    y: 1,
    width: 5,
    height: 5,
    fill: 'paper',
    stroke: 'ink',
    strokeWidth: 2,
  });
  guest.dispose();
  for (const prop of ['onClick={()=>1}', 'href="x"', 'style={1}', 'dangerouslySetInnerHTML={1}'])
    expect(() => compileAnswerUi(wrap('', `<text ${prop}>x</text>`))).toThrow(
      'Invalid text prop'
    );
});

const shown = (setup: string, expression: string) => {
  const { guest, frame } = open(setup, `<text>{String(${expression})}</text>`);
  guest.dispose();
  return item(frame, 0)['text'];
};
test('reading an entry means what it means in JavaScript', () => {
  const setup =
    'const list=["a","b"]; const rates={basic:10,"Extra large":30,length:7}; const [none]=useState(null)';
  for (const [expression, expected] of [
    ['list[none]', 'undefined'],
    ['list[""]', 'undefined'],
    ['list[true]', 'undefined'],
    ['list["1"]', 'b'],
    ['list["length"]', 'undefined'],
    ['list[-1]', 'undefined'],
    ['rates["basic"]', '10'],
    ['rates["Extra large"]', '30'],
    ['rates["constructor"]', 'undefined'],
    ['rates["$basic"]', 'undefined'],
    ['rates["__proto__"]', 'undefined'],
    ['rates.length+list.length', '9'],
    ['[{length:2,width:3}].map(({length,width})=>length*width)[0]', '6'],
  ])
    expect(shown(setup, expression), expression).toBe(expected);
  expect(() => shown(setup, 'none["x"]')).toThrow();
});
test('a file helper keeps its name everywhere', () => {
  const [program] = compileAnswerUi(
    ':::jsx\nfunction Number(x){return x*2}\nfunction Answer(){const y=Number(4)\nreturn <stack>\n<text>{y+Number(4)}</text>\n</stack>}\n:::'
  );
  const guest = engine.open();
  expect(item(guest.install(program), 0)).toMatchObject({ text: '16' });
  guest.dispose();
});
test('native text searches and unknown number options are refused', () => {
  for (const expression of [
    '"a".repeat(20000)',
    '"a".padStart(20000,"b")',
    '"a".repeat(9000).includes("a".repeat(4500)+"b")',
    '(1).toLocaleString("en-US",{style:"currency",currency:"constructor"})',
    '(1).toLocaleString("en-US",{style:"unit",unit:"liter"})',
  ])
    expect(() => shown('', expression), expression).toThrow();
});
test('a setting of a number format that has no meaning is the usual one', () => {
  for (const options of ['{style:"list"}', '{notation:"words"}', '{signDisplay:"loud"}'])
    expect(shown('', `(1234.5).toLocaleString("en-US",${options})`)).toBe('1,234.5');
});
test('a position stays a position among text choices, and a value a value', () => {
  const { guest } = open(
    'const names=["a","b","c","d"]; const [i,setI]=useState(0); const [n,setN]=useState(null)',
    `<select label="Names" options={names} value={i} onChange={setI}/>
<select label="Sizes" options={[2,4,8]} value={n} onChange={setN}/>
<text>{names[i]+" "+n}</text>`
  );
  for (const [pick, text] of [
    [1, 'b null'],
    [3, 'd null'],
    [0, 'a null'],
  ] as const) {
    const frame = guest.input(3, 0, viewChange(0, pick));
    expect(item(frame, 0)).toMatchObject({ value: pick });
    expect(item(frame, 1)).toMatchObject({ value: -1 });
    expect(item(frame, 2)).toMatchObject({ text });
  }
  expect(item(guest.input(3, 1, viewChange(0, 2)), 2)).toMatchObject({
    text: 'a 8',
  });
  guest.dispose();
});
test('a choice that is no longer offered becomes the first one', () => {
  const { guest } = open(
    'const cities={US:["NYC","LA"],FR:["Paris","Nice"]}; const [c,setC]=useState("US"); const [t,setT]=useState("LA")',
    `<select label="Country" options={["US","FR"]} value={c} onChange={setC}/>
<select label="City" options={cities[c]} value={t} onChange={setT}/>
<text>{t}</text>`
  );
  const frame = guest.input(3, 0, viewChange(0, 1));
  expect(item(frame, 1)).toMatchObject({ options: ['Paris', 'Nice'], value: 0 });
  expect(item(frame, 2)).toMatchObject({ text: 'Paris' });
  guest.dispose();
});
test('settling rounds inward and leaves a locked control alone', () => {
  const third = open(
    'const [t,setT]=useState(9); const [s,setS]=useState(3)',
    `<input type="range" label="T" min={0} max={9} value={t} onChange={setT}/>
<input type="range" label="S" min={0} max={t/3} step={0.001} value={s} onChange={setS}/>
<text>{t/3-s >= 0 ? "ok" : "short"}</text>`
  );
  expect(item(third.guest.input(3, 0, viewChange(0, 2)), 2)).toMatchObject({
    text: 'ok',
  });
  third.guest.dispose();
  const locked = open(
    'const [t,setT]=useState(9); const [s,setS]=useState(9)',
    `<input type="range" label="T" min={0} max={9} value={t} onChange={setT}/>
<input type="range" label="S" disabled={true} min={0} max={t} value={s} onChange={setS}/>`
  );
  expect(item(locked.guest.input(2, 0, viewChange(0, 2)), 1)).toMatchObject({
    value: 9,
    max: 9,
  });
  locked.guest.dispose();
});
test('a number field with no lowest value steps from zero', () => {
  const { guest } = open(
    'const [n,setN]=useState(30)',
    '<input type="number" label="Minutes" step={15} value={n} onChange={setN}/>'
  );
  expect(item(guest.input(1, 0, viewChange(0, 45)), 0)).toMatchObject({ value: 45 });
  expect(() => guest.input(1, 0, viewChange(0, 50))).toThrow('Invalid input');
  guest.dispose();
});
test('a queued choice whose meaning changed is dropped, and each control hears of its own rejection', () => {
  const city = (options: string[]) =>
    ({
      type: 'view',
      items: [
        { tag: 'row', depth: 0 },
        { tag: 'select', depth: 1, label: 'City', options, value: 0, change: true },
        { tag: 'button', depth: 1, text: 'Go', press: true },
      ],
    } as const);
  const frameOf = (options: string[]) =>
    validateFrame({ revision: 1, nodes: [city(options)] });
  const reasons: unknown[] = [];
  const delivery = createFrameDelivery(
    () => undefined,
    (r) => reasons.push(r)
  );
  delivery.publish(frameOf(['NYC', 'LA']));
  delivery.enqueue(0, viewChange(1, 1));
  delivery.publish(delivery.reconcile(frameOf(['Paris', 'Nice']), true));
  expect(delivery.take()).toBeUndefined();
  expect(reasons).toEqual([{ code: 'stale-input', index: 0, revision: 1 }]);
  // A control that only moved takes its queued value along.
  const moved = frameOf(['Paris', 'Nice']);
  const [node] = moved.nodes;
  if (node.type !== 'view') throw Error('Expected a view');
  node.items.splice(1, 0, { tag: 'text', depth: 1, text: 'New' });
  delivery.enqueue(0, viewChange(1, 1));
  const after = delivery.reconcile(moved, true);
  expect(delivery.take()).toEqual([0, viewChange(2, 1)]);
  delivery.publish(after);
  delivery.publish(frameOf(['Paris', 'Nice']));
  // The press that waits behind a refused choice does not hide the refusal.
  delivery.enqueue(0, viewChange(1, 1));
  delivery.take();
  delivery.enqueue(0, 3);
  delivery.reject({ type: 'rejected', revision: 1, index: 0 });
  delivery.take();
  // The refusal names its control where the frame that brings it has it.
  delivery.publish(delivery.reconcile(moved, true));
  expect(reasons).toHaveLength(2);
  expect(reasons[1]).toEqual({
    code: 'constraint',
    index: 0,
    item: 2,
    revision: 1,
  });
  delivery.dispose();
});

test('typing a new limit passes through small numbers without losing what depends on it', () => {
  const { guest } = open(
    'const [t,setT]=useState(480000); const [s,setS]=useState(90000)',
    `<input type="number" label="Total" min={0} value={t} onChange={setT}/>
<input type="range" label="Share" min={0} max={t} value={s} onChange={setS}/>`
  );
  const type = (n: number) => item(guest.input(2, 0, viewChange(0, n)), 1);
  expect(type(6)).toMatchObject({ value: 6 });
  expect(type(60)).toMatchObject({ value: 60 });
  expect(type(600000)).toMatchObject({ value: 90000 });
  // Moving the dependent control itself is a choice. Nothing older returns.
  type(100);
  guest.input(2, 1, viewChange(0, 50));
  expect(type(600000)).toMatchObject({ value: 50 });
  guest.dispose();
});
test('every dependent control follows, however many there are', () => {
  const names = Array.from({ length: 12 }, (_, i) => 'abcdefghijkl'[i]);
  const { guest } = open(
    'const [m,setM]=useState(9);' +
      names.map((n) => `const [${n},set_${n}]=useState(9)`).join(';'),
    `<input type="range" label="M" min={0} max={9} value={m} onChange={setM}/>
<stack>${names
      .map((n) => `<input type="range" label="R${n}" min={0} max={m} value={${n}} onChange={set_${n}}/>`)
      .join('')}</stack>`
  );
  const frame = guest.input(2, 0, viewChange(0, 2));
  names.forEach((_, i) =>
    expect(item(frame, 1, i + 1)).toMatchObject({ value: 2, max: 2 })
  );
  guest.dispose();
});
test('a choice cleared on purpose stays clear', () => {
  const { guest } = open(
    'const sets=[["Paris","Rome"],["Oslo","Bern"]]; const [q,setQ]=useState(0); const [a,setA]=useState(null)',
    `<select label="Answer" options={sets[q]} value={a} onChange={setA}/>
<button onPress={()=>setA(null)}>Clear</button>
<button onPress={()=>{setQ(1);setA(null)}}>Next</button>
<text>{a ?? "Pick one"}</text>`
  );
  for (const press of [1, 2]) {
    expect(item(guest.input(4, 0, viewChange(0, 1)), 0)).toMatchObject({ value: 1 });
    const frame = guest.input(4, press, 1);
    expect(item(frame, 0)).toMatchObject({ value: -1 });
    expect(item(frame, 0)).not.toHaveProperty('lost');
    expect(item(frame, 3)).toMatchObject({ text: 'Pick one' });
  }
  guest.dispose();
});
test('a lost choice is found when the same edit moves its control', () => {
  const { guest } = open(
    'const c={US:["NYC","LA"],FR:["Paris","Nice"]}; const [k,setK]=useState("US"); const [t,setT]=useState("LA")',
    `<stack><select label="Country" options={["US","FR"]} value={k} onChange={setK}/>{k==="FR" && <text>Euro</text>}<select label="City" options={c[k]} value={t} onChange={setT}/><text>{t}</text></stack>`
  );
  const frame = guest.input(1, 0, viewChange(1, 1));
  expect(item(frame, 0, 3)).toMatchObject({ label: 'City', value: 0 });
  expect(item(frame, 0, 4)).toMatchObject({ text: 'Paris' });
  guest.dispose();
});
test('edits queued behind one that inserts an item reach their own controls', () => {
  const { guest, frame } = open(
    'const [on,setOn]=useState(false); const [a,setA]=useState(1); const [b,setB]=useState(1); const [c,setC]=useState(1)',
    `<stack><input type="checkbox" label="More" checked={on} onChange={setOn}/>{on && <text>Note</text>}${['a', 'b', 'c']
      .map((n) => `<input type="range" label="${n}" min={0} max={9} value={${n}} onChange={set${n.toUpperCase()}}/>`)
      .join('')}</stack>`
  );
  const reasons: unknown[] = [];
  const delivery = createFrameDelivery(
    () => undefined,
    (r) => reasons.push(r)
  );
  delivery.publish(frame);
  let accepted = frame;
  const work = () => {
    const edit = delivery.take();
    if (!edit) return false;
    accepted = delivery.reconcile(guest.input(1, ...edit), true);
    delivery.publish(accepted);
    return true;
  };
  delivery.enqueue(0, viewChange(1, 1));
  delivery.enqueue(0, viewChange(2, 5));
  delivery.enqueue(0, viewChange(4, 7));
  work();
  // Sent while the page still shows the frame before the note.
  delivery.enqueue(0, viewChange(3, 6));
  while (work());
  expect(guest.checkpoint().state).toEqual([true, 5, 6, 7]);
  expect(reasons).toEqual([]);
  delivery.dispose();
  guest.dispose();
});
test('a list is sorted in place only where it was made', () => {
  const median =
    'function median(xs){const s=[...xs]; s.sort((a,b)=>a-b); return s[Math.floor(s.length/2)]}';
  expect(shown(median, 'median([9,1,5])')).toBe('5');
  expect(
    shown('function back(xs){const s=xs.slice(); s.reverse(); return s.join(",")}', 'back([9,1,5])')
  ).toBe('5,1,9');
  // A list that may be state is never changed, and the copy is never lost.
  expect(() =>
    shown('function first(xs){xs.sort((a,b)=>a-b); return xs[0]}', 'first([9,1,5])')
  ).toThrow('Use the list that .sort returns');
});
test('a text is never longer than 16,384 characters', () => {
  expect(() => shown('', '"a".padStart(16385,"b").length')).toThrow();
  expect(shown('', '"a".padStart(16384,"b").length')).toBe('16384');
  expect(shown('', 'String(["a"].includes("a".padStart(300,"b")))')).toBe('false');
  expect(shown('', '"7".padStart(3,"0")')).toBe('007');
});
test('text on its own lines keeps the space next to a value', () => {
  const { guest, frame } = open(
    'const n=5',
    '<text>\n  Total {n} dollars\n</text>\n<text>You save {n} dollars\n  a year</text>'
  );
  expect(item(frame, 0)).toMatchObject({ text: 'Total 5 dollars' });
  expect(item(frame, 1)).toMatchObject({ text: 'You save 5 dollars a year' });
  guest.dispose();
});
test('a number among written numbers is one of them', () => {
  const { guest, frame } = open(
    'const [n,setN]=useState(10)',
    `<select label="Years" options={["1","2","10","20"]} value={n} onChange={v=>setN(Number(v))}/>
<text>{n*2}</text>`
  );
  expect(item(frame, 0)).toMatchObject({ value: 2 });
  const after = guest.input(2, 0, viewChange(0, 3));
  expect(item(after, 0)).toMatchObject({ value: 3 });
  expect(item(after, 1)).toMatchObject({ text: '40' });
  guest.dispose();
});
test('compact amounts and every currency agree with Intl', () => {
  const compact = { notation: 'compact', style: 'currency', currency: 'USD' };
  const cases: [number, Record<string, string>][] = [
    ...[0, 0.00123, 0.05, 0.123, 0.994, 1.26, 9.96, 1234].map(
      (n): [number, Record<string, string>] => [n, compact]
    ),
    ...['KWD', 'CLP', 'XAF', 'XOF', 'XPF', 'XCD', 'EUR', 'SEK'].map(
      (currency): [number, Record<string, string>] => [1234.5678, { style: 'currency', currency }]
    ),
  ];
  for (const [n, options] of cases)
    expect(
      shown('', `(${n}).toLocaleString("en-US",${JSON.stringify(options).replace(/"(\w+)":/g, '$1:')})`),
      n + ' ' + options['currency']
    ).toBe(n.toLocaleString('en-US', options));
  // An older Node still writes two decimals here.
  expect(
    shown('', '(1234.5678).toLocaleString("en-US",{style:"currency",currency:"HUF"})')
  ).toBe('HUF\u00a01,235');
});
test('two slips with one possible reading are mended', () => {
  const { guest, frame } = open(
    'const list=[{name:"A"},{name:"B"}]; const [c,setC]=useState("B")',
    '<select label="Pick" options={list.map p => p.name} value={c} onChange={setC}/>'
  );
  expect(item(frame, 0)).toMatchObject({ options: ['A', 'B'], value: 1 });
  guest.dispose();
  const [program] = compileAnswerUi(
    ':::jsx\nfunction Answer(){\nreturn (\n<stack>\n<text>Hi</text>\n</stack>\n}\n:::'
  );
  expect(program).toBeDefined();
});
describe('a file that stops before its last closers', () => {
  const head = ':::jsx\nfunction Answer(){\nconst [n,setN]=useState(4)\n';
  const body = '<stack>\n<text>{n + 1}</text>\n<stack><text>Deep</text></stack>\n</stack>';
  test.each([
    ['the parenthesis and the brace', 'return (\n' + body + '\n'],
    ['both, right after the tag', 'return (\n' + body],
    ['the brace after a parenthesis', 'return (\n' + body + '\n)\n'],
    ['the brace after a semicolon', 'return (\n' + body + '\n);\n'],
    ['the brace of a return without parentheses', 'return ' + body + '\n'],
  ])('is read as if %s were there', (_, rest) => {
    const guest = engine.open();
    const programs = compileAnswerUi(head + rest + '\n:::');
    const whole = compileAnswerUi(head + 'return (\n' + body + '\n)\n}\n:::');
    expect(programs).toEqual(whole);
    const frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
    expect(item(frame, 0)).toMatchObject({ text: '5' });
    guest.dispose();
  });
  test('the same file arriving line by line', () => {
    const programs: unknown[] = [];
    const compiler = createCompiler((p) => programs.push(p));
    for (const line of (head + 'return (\n' + body + '\n:::').split('\n'))
      compiler.push(line + '\n');
    compiler.finish();
    expect(programs).toHaveLength(2);
  });
  test('a broken file still reports its own mistake at its own line', () => {
    const block = (source: string) => '```answer-ui-v1\n' + source + '\n```';
    const start = 'function Answer() {\n  const [n, setN] = useState(4)\n';
    // A slip in the middle, and the closers missing too.
    expect(
      checkMessage(block(start + '  const twice = n *\n  return (\n    ' + body)).diagnostics
    ).toEqual([{ index: 0, line: 4, message: 'Unexpected token' }]);
    // An element left open is not a missing closer.
    expect(
      checkMessage(block(start + '  return (\n    <stack>\n<text>{n}</text>')).diagnostics
    ).toMatchObject([{ index: 0, line: 5 }]);
    // A helper that stopped early is not the answer.
    expect(
      checkMessage(block('function Card() {\n  return (\n    ' + body)).diagnostics
    ).toMatchObject([{ index: 0, line: 6, message: 'Unexpected token, expected ","' }]);
    // The closers are no license for anything else.
    expect(
      checkMessage(block(start + '  return (\n    <stack>\n<text>{m}</text>\n</stack>')).diagnostics
    ).toEqual([{ index: 0, line: 5, message: 'Unbound name m' }]);
  });
});
