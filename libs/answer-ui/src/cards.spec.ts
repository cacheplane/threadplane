import { expect, test, describe } from 'vitest';
import { compileAnswerUi, createCompiler } from './compiler-api';
import { acceptsViewInput, viewChart } from './primitives';
import { createRuntime } from './runtime';
import { viewChange, viewMark } from './view/codes';
import type { ViewItem } from './api';

const engine = await createRuntime();
const wrap = (state: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' + state + '\nreturn (<stack>\n' + body + '\n</stack>)\n}\n:::';
function open(body: string, state = 'const [n,setN]=useState(0)') {
  const guest = engine.open();
  const frame = compileAnswerUi(wrap(state, body)).map((p) => guest.install(p)).at(-1);
  const items = (nodes: unknown) => (nodes as { items: ViewItem[] }[])[0].items;
  return {
    items: items(frame?.nodes),
    send(code: number) {
      return items((guest.inputMessage(frame?.revision ?? 0, 0, code) as { nodes: unknown }).nodes);
    },
  };
}

describe('a card', () => {
  test('is one button when it can be pressed', () => {
    const { items, send } = open('<box pressed={n>0} onPress={()=>setN(n+1)}><text>Oak</text><text size="small">{n}</text></box>');
    expect(items[0]).toMatchObject({ tag: 'box', press: true, pressed: false });
    const next = send(1);
    expect(next[0].pressed).toBe(true);
    expect(next[2].text).toBe('1');
  });
  test('with a control inside stays a plain card, and the control works', () => {
    const { items, send } = open('<box pressed onPress={()=>setN(9)}><button onPress={()=>setN(n+1)}>Add</button><text>{n}</text></box>');
    expect(items[0]).toEqual({ tag: 'box', depth: 0 });
    expect(send(2)[2].text).toBe('1');
  });
  test('with nothing to read goes by its number', () => {
    const { items } = open('<grid columns={2}>{[0,1].map(i=><box onPress={()=>setN(i)} />)}</grid>');
    expect(items.map((p) => p.label)).toEqual([undefined, '1', '2']);
  });
  test('takes no value for being pressed when it is no button', () => {
    expect(open('<box pressed={true} disabled><text>{n}</text></box>').items[0]).toEqual({ tag: 'box', depth: 0 });
  });
});

describe('a color', () => {
  test.each([
    ['#8fb8a0', '#8fb8a0'],
    ['#8FB8A0', '#8fb8a0'],
    ['#8ba', '#88bbaa'],
    ['#8ba9', '#88bbaa'],
    ['#8fb8a080', '#8fb8a0'],
    ['tint', 'tint'],
    ['red', 'bad'],
  ])('%s is %s', (written, used) => {
    expect(open(`<box fill="${written}"><text>{n}</text></box>`).items[0].fill).toBe(used);
  });
  test.each(['purple', 'url(#a)', '#12', '#zzzzzz', 'rgb(1,2,3)', '#123456;x', '#1234567'])('%s is refused', (written) => {
    expect(() => open(`<box fill="${written}"><text>{n}</text></box>`)).toThrow();
  });
});

describe('a chart to slide along', () => {
  const chart = (props: string) => `<chart kind="line" label="Left" labels={["A","B","C"]} values={[3,2,1]} ${props} />`;
  test('moves its mark', () => {
    const { items, send } = open(chart('mark={n} onMark={setN}'));
    expect(items[0]).toMatchObject({ scrub: true, mark: 0 });
    expect(items[0].change).toBeUndefined();
    expect(send(viewMark(0, 2))[0].mark).toBe(2);
  });
  test('takes only its own positions', () => {
    const { items } = open(chart('mark={n} onMark={setN}'));
    expect([0, 2, 3, -1, 0.5].map((at) => acceptsViewInput(items, viewMark(0, at)))).toEqual([true, true, false, false, false]);
    expect(acceptsViewInput(items, viewChart(0, 1, 1))).toBe(false);
  });
  test('starts inside the chart', () => {
    expect(open(chart('onMark={setN}')).items[0].mark).toBe(0);
    expect(open(chart('mark={40} onMark={setN}')).items[0].mark).toBe(2);
  });
  test('whose values can be changed keeps to that', () => {
    const { items } = open(chart('mark={n} onMark={setN} min={0} max={9} onChange={(i,v)=>setN(v)}'));
    expect(items[0].scrub).toBeUndefined();
    expect(items[0].change).toBe(true);
  });
});

describe('a chart that points out one label', () => {
  const chart = (mark: string) => `<chart kind="line" label="Left" labels={["A","B","C"]} values={[3,2,1]} mark={${mark}} onMark={() => {}} />`;
  test.each([
    ['0.4', 0],
    ['1.5', 2],
    ['2.9', 2],
    ['"1"', 1],
    // A place outside the chart, or none.
    ['3', undefined],
    ['["A"].indexOf("B")', undefined],
    ['null', undefined],
  ])('at %s', (mark, at) => {
    for (const written of [chart(mark), chart(mark).replace(' onMark={() => {}}', '')])
      expect(open(written).items[0].mark).toBe(at);
  });
  test('follows a slider with half steps, and is gone past the last label', () => {
    const slider = '<input type="range" label="Years" min={0} max={4} step={0.5} value={n} onChange={setN} />';
    const { send } = open(`<box>${slider}${chart('n')}</box>`);
    expect(send(viewChange(1, 1.5))[2].mark).toBe(2);
    expect(open(`<box>${slider}${chart('n')}</box>`).send(viewChange(1, 4))[2]).not.toHaveProperty('mark');
  });
});

describe('an empty handler that a tag can do without', () => {
  const chart = (props: string) => `<chart kind="line" label="Left" labels={["A","B","C"]} values={[3,2,1]} mark={n} ${props} />`;
  const ball = (props: string) => `<svg width={9} height={9} label="L"><circle cx={n} cy={5} r={2} fill="ink" ${props} /></svg>`;
  test.each(['() => {}', 'i => {}', '() => undefined', '() => { return }'])('leaves a picture or a card: %s', (empty) => {
    const same = (written: string, plain: string) => expect(open(written).items).toEqual(open(plain).items);
    same(chart(`onMark={${empty}}`), chart(''));
    same(chart(`total={6} onChange={${empty}}`), chart(''));
    same(`<box onPress={${empty}}><text>Oak</text></box>`, '<box><text>Oak</text></box>');
    // Without a handler it needs no label either.
    same(ball(`onDrag={${empty}}`), ball(''));
    same(ball(`label="Ball" onPress={${empty}}`), ball('label="Ball"'));
  });
  test('leaves the other handler its work', () => {
    const { items, send } = open(chart('onChange={() => {}} onMark={setN}'));
    expect(items[0]).toMatchObject({ scrub: true });
    expect(send(viewMark(0, 2))[0].mark).toBe(2);
  });
  test('stays where the tag needs it or says more with it', () => {
    expect(open('<button onPress={() => {}}>Go</button>').items[0].press).toBe(true);
    expect(open('<input label="A" type="range" value={n} onChange={() => {}} />').items[0].change).toBe(true);
    // Only a button can look chosen.
    expect(open('<box pressed={n===0} onPress={() => {}}><text>Oak</text></box>').items[0]).toMatchObject({ press: true, pressed: true });
  });
  test('is left out in every child of an answer that arrives line by line', () => {
    const programs: string[] = [];
    const compiler = createCompiler((program) => programs.push(program.source));
    const source = wrap('const [n,setN]=useState(0)', chart('onMark={() => {}}') + '\n<button onPress={() => setN(1)}>Go</button>');
    const lines = source.split('\n').map((line) => line + '\n');
    const seen = lines.map((line) => (compiler.push(line), programs.length));
    // Drawn before its end, and already without the handler.
    expect(seen[lines.findIndex((line) => line.startsWith('<chart'))]).toBe(1);
    expect(programs[0]).not.toContain('onMark');
  });
});

describe('a list call without its parentheses', () => {
  test.each([
    ['both missing', '{[1,2].map i => <text>{Math.max(i, n)}</text>}'],
    ['the first missing', '{[1,2].map i => <text>{Math.max(i, n)}</text>)}'],
  ])('is read as meant: %s', (_, body) => {
    expect(open(body).items.filter((p) => p.tag === 'text').map((p) => p.text)).toEqual(['1', '2']);
  });
  test('in a prop, with brackets of its own', () => {
    const { items } = open('<svg width={9} height={9} label="L"><polyline points={[1,2].map i => [Math.abs(i), n]} stroke="ink" /></svg>');
    expect(items[1].points).toEqual([[1, 0], [2, 0]]);
  });
  test('leaves words alone', () => {
    const { items } = open('<text>{"use list.map x => y) here"}</text>');
    expect(items[0].text).toBe('use list.map x => y) here');
  });
});
