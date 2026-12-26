import { beforeAll, describe, expect, test, vi } from 'vitest';
import { connect } from './client';
import { compileAnswerUi } from './compiler-api';
import { createGuests, type Request } from './guests';
import { createWorkerPool } from './pool';
import { viewChange, viewChart } from './primitives';
import type { InputValue } from './api';
import { mergeUpdate, validateFrame, type Frame, type Update } from './protocol';
import { createRuntime } from './runtime';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const pay = 'const [list, setList] = useState([1200, 800, 600, 400])';
const names = '["Stall", "Cloth", "Thread", "Other"]';
const chart = (props: string, kind = 'bar', labels = names) =>
  `<chart kind="${kind}" label="Costs" labels={${labels}} ${props} />`;
const whole = 'values={list} onChange={(i, v, all) => setList(all)}';
function open(state: string, body: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(
    `:::jsx\nfunction Answer() {\n${state}\nreturn <stack>\n${body}\n</stack>\n}\n:::`
  );
  const frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
  const item = (shown: Frame) => {
    const [node] = shown.nodes;
    if (node.type !== 'view') throw Error('Expected JSX');
    return node.items[0];
  };
  let revision = frame.revision;
  function send(node: number, code: number) {
    const reply = guest.inputMessage(revision, node, code);
    if ('type' in reply) throw Error(String(reply.type));
    revision = reply.revision;
  }
  return {
    guest,
    item: item(frame),
    /** Give one value a new amount. The amounts the program has then. */
    drag(at: number, value: number, item = 0) {
      send(0, viewChart(item, at, value));
      return (guest.checkpoint().state as number[][])[0];
    },
    slide: send,
  };
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

test('a chart hands its handler the whole new list', () => {
  const { guest, drag } = open(pay, chart(whole));
  expect(drag(1, 900)).toEqual([1200, 900, 600, 400]);
  guest.dispose();
});

describe('a chart with a total', () => {
  test('gives the dragged part its own amount and takes it from the others in proportion', () => {
    const { guest, item, drag } = open(pay, chart(whole + ' total={3000} step={10}'));
    expect(item).toMatchObject({ total: 3000, min: 0, max: 3000, step: 10 });
    expect(drag(0, 2250)).toEqual([2250, 330, 250, 170]);
    guest.dispose();
  });
  test('gives back what a drag took when it returns', () => {
    const { guest, drag } = open(pay, chart(whole + ' total={3000} step={10}'));
    drag(0, 3000);
    expect(drag(0, 2990)).toEqual([2990, 10, 0, 0]);
    expect(drag(0, 1200)).toEqual([1200, 800, 600, 400]);
    guest.dispose();
  });
  test('leaves the parts already set alone while the rest can make room', () => {
    const { guest, drag } = open(pay, chart(whole + ' total={3000} step={10}'));
    drag(0, 1500);
    const second = drag(1, 1000);
    expect(second.slice(0, 2)).toEqual([1500, 1000]);
    expect(sum(second)).toBe(3000);
    // The rest has 500 to give. The one set first gives what is missing.
    expect(drag(2, 900)).toEqual([1100, 1000, 900, 0]);
    guest.dispose();
  });
  test.each([
    ['whole shares', '[34, 33, 33]', 'total={100}'],
    ['thirds', '[1, 1, 1]', 'total={1} step={0.05}'],
    ['a total off the steps', '[100, 100, 87.55]', 'total={287.55} step={20}'],
    ['its own limits', '[8, 8, 8]', 'total={24} min={4} max={12} step={0.5}'],
    ['limits too tight to add up', '[8, 8, 8]', 'total={24} max={5}'],
    ['values that do not add up yet', '[5, 1, 1]', 'total={40}'],
    ['nothing to take from', '[12, 0, 0]', 'total={12}'],
  ])('adds up exactly with %s', (_, seed, props) => {
    const { guest, item, drag } = open(
      `const [list, setList] = useState(${seed})`,
      chart(whole + ' ' + props, 'bar', '["A", "B", "C"]')
    );
    const { min = 0, max = 0, step = 1, total = 0 } = item;
    for (const [at, share] of [[0, 0.7], [1, 0], [2, 1], [1, 0.4], [0, 0.2], [0, 1]]) {
      const value = Number((min + Math.round((share * (max - min)) / step) * step).toFixed(3));
      const list = drag(at, Math.min(value, max));
      expect(list[at]).toBe(Math.min(value, max));
      expect(sum(list)).toBeCloseTo(total, 6);
      for (const part of list) {
        expect(part).toBeGreaterThanOrEqual(min - 1e-9);
        expect(part).toBeLessThanOrEqual(max + 1e-9);
      }
    }
    guest.dispose();
  });
  test('goes no further than the others can make room', () => {
    const { guest, item, drag } = open(
      'const [list, setList] = useState([5, 5, 5])',
      chart(whole + ' total={15} min={2} max={20}', 'line', '["A", "B", "C"]')
    );
    expect(item).toMatchObject({ min: 2, max: 11 });
    expect(drag(2, 11)).toEqual([2, 2, 11]);
    guest.dispose();
  });
  test('lets a part past the limit of the program keep what a person gives it', () => {
    const { guest, item, drag } = open(
      'const [list, setList] = useState([1800, 600, 100])',
      chart(whole + ' total={2500} min={200} max={1500} step={50}', 'bar', '["A", "B", "C"]')
    );
    expect(item).toMatchObject({ min: 100, max: 1800 });
    expect(drag(0, 1700)).toEqual([1700, 700, 100]);
    guest.dispose();
  });
  test.each(['100 / 3', '0.7 + 0.1 + 0.1', '24.0004'])(
    'can give one part all of a total of %s',
    (total) => {
      const { guest, item, drag } = open(
        'const [list, setList] = useState([0.1, 0.1, 0.1])',
        chart(whole + ` total={${total}} step={0.5}`, 'bar', '["A", "B", "C"]')
      );
      const { max = 0 } = item;
      expect(item.total).toBe(max);
      expect(drag(1, max)).toEqual([0, max, 0]);
      guest.dispose();
    }
  );
  test('does not hold on to a step that is no number', () => {
    const { guest, drag } = open(pay, chart(whole + ' total={3000} step={0 / 0}'));
    const list = drag(0, 2200);
    expect(list[0]).toBe(2200);
    expect(sum(list)).toBeCloseTo(3000, 6);
    guest.dispose();
  });
  test('does not take the parts of one chart for those of another', () => {
    const { guest, drag, slide } = open(
      'const [list, setList] = useState([16, 7, 7]); const [other, setOther] = useState([10, 10, 10])',
      '<stack>' +
        chart(whole + ' total={30} step={1}', 'bar', '["A", "B", "C"]') +
        '<chart kind="bar" label="Other" labels={["A", "B", "C"]} values={other} total={30} step={1} onChange={(i, v, all) => setOther(all)} /></stack>'
    );
    // Both show 16, 7 and 7. Only one of them had its first part set.
    slide(0, viewChart(2, 0, 16));
    expect(drag(1, 23, 1)).toEqual([5, 23, 2]);
    guest.dispose();
  });
  test('starts over when the program sets values of its own', () => {
    const { guest, drag, slide } = open(
      pay + '\nconst [n, setN] = useState(0)',
      chart(whole + ' total={3000} step={10}') +
        '\n<input type="range" label="N" min={0} max={9} value={n} onChange={v => { setN(v); setList([1200, 800, 600, 400]) }} />'
    );
    drag(0, 1500);
    expect(drag(1, 1000)[0]).toBe(1500);
    slide(1, viewChange(0, 1));
    expect(drag(2, 1200)).toEqual([900, 600, 1200, 300]);
    guest.dispose();
  });
  test('works on amounts the program derives from shares', () => {
    const { guest, drag } = open(
      'const [list, setList] = useState([0.5, 0.3, 0.2])',
      chart(
        'values={list.map(x => x * 4500)} onChange={(i, v, all) => setList(all.map(x => x / 4500))} total={4500} step={50}',
        'bar',
        '["A", "B", "C"]'
      )
    );
    expect(drag(1, 2250).map((x) => Math.round(x * 4500))).toEqual([1600, 2250, 650]);
    expect(drag(0, 2000).map((x) => Math.round(x * 4500))).toEqual([2000, 2250, 250]);
    guest.dispose();
  });
  test.each(['0', '-5', '1 / 0', '"a"'])('ignores a total of %s', (total) => {
    const { guest, item, drag } = open(pay, chart(whole + ` total={${total}}`));
    expect(item.total).toBeUndefined();
    expect(drag(0, 1500)).toEqual([1500, 800, 600, 400]);
    guest.dispose();
  });
  test('is a picture without a handler', () => {
    const { guest, item } = open(pay, chart('values={list} total={3000}'));
    expect(item.change).toBeUndefined();
    expect(item.total).toBeUndefined();
    // A frame that says otherwise is refused.
    const nodes = (more = {}) => [{ type: 'view', items: [{ ...item, total: 3000, ...more }] }];
    expect(() => validateFrame({ revision: 1, nodes: nodes() })).toThrow();
    const edit = { change: true, min: 0, max: 3000, step: 1 };
    expect(() => validateFrame({ revision: 1, nodes: nodes(edit) })).not.toThrow();
    expect(() => validateFrame({ revision: 1, nodes: nodes({ ...edit, total: 1e9 }) })).toThrow();
    guest.dispose();
  });
});
describe('what a chart with a total remembers', () => {
  const total = ' total={3000} step={10}';
  const amounts = 'list.map((n, i) => ' + names + '[i] + " $" + n)';
  // Refuses to be drawn past a part of 2900.
  const never = '<svg width={90} height={9} label="S"><circle cx={list[0] > 2900 ? 99999 : 9} cy={4} r={3} fill="ink" /></svg>';
  /** A program whose guest can be suspended, and what its charts show. */
  function desk(state: string, body: string) {
    const programs = compileAnswerUi(
      `:::jsx\nfunction Answer() {\n${state}\nreturn <stack>\n${body}\n</stack>\n}\n:::`
    );
    let guest = engine.open();
    let frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
    const send = (node: number, code: InputValue) => {
      const reply = guest.inputMessage(frame.revision, node, code);
      if ('type' in reply) return reply.type;
      frame = mergeUpdate(frame, reply as Update);
      return undefined;
    };
    const charts = () =>
      frame.nodes.flatMap((node, n) =>
        node.type === 'view'
          ? node.items.flatMap((p, i) => (p.total ? [{ n, i, p }] : []))
          : []
      );
    return {
      send,
      frame: () => frame,
      programs,
      mark: () => guest.checkpoint(),
      drag(at: number, value: number, which = 0) {
        const { n, i } = charts()[which];
        const said = send(n, viewChart(i, at, value));
        return said ?? charts()[which].p.series?.[0][1];
      },
      press(label: string) {
        for (const [n, node] of frame.nodes.entries())
          if (node.type === 'view')
            for (const [i, p] of node.items.entries())
              if (p.text === label) return send(n, i + 1);
        throw Error('No button');
      },
      /** As when a block leaves the screen and comes back. */
      suspend(change = (mark: unknown) => mark) {
        const mark = change(JSON.parse(JSON.stringify(guest.checkpoint())));
        guest.dispose();
        guest = engine.open();
        expect(guest.restore(mark, programs, frame)).toEqual(frame);
        expect(guest.checkpoint()).toEqual(mark);
      },
      close: () => guest.dispose(),
    };
  }
  const slider =
    '<input type="range" label="N" min={0} max={9} value={n} onChange={setN} /><svg width={90} height={9} label="T"><circle cx={n > 5 ? 99999 : 9} cy={4} r={3} fill="ink" /></svg>';
  type Desk = ReturnType<typeof desk>;
  const between: [string, (d: Desk) => void][] = [
    ['nothing', () => undefined],
    ['a refused edit of another control', (d) => expect(d.send(1, viewChange(1, 9))).toBe('rejected')],
    ['a refused step of the drag itself', (d) => expect(d.drag(0, 2950)).toBe('rejected')],
    ['a suspension', (d) => d.suspend()],
    ['a refusal and two suspensions', (d) => {
      d.suspend();
      d.send(1, viewChange(1, 9));
      d.suspend();
    }],
  ];
  for (const labels of [names, amounts])
    test.each(between)(`survives %s, labelled ${labels === names ? 'by name' : 'with the amounts'}`, (_, event) => {
      const state = pay + '; const [n, setN] = useState(0)';
      const body = chart(whole + total, 'bar', labels) + `\n<stack>${slider}</stack>\n` + never;
      const back = desk(state, body);
      back.drag(0, 2700);
      event(back);
      expect(back.drag(0, 1200)).toEqual([1200, 800, 600, 400]);
      back.close();
      const kept = desk(state, body);
      kept.drag(0, 1500);
      kept.drag(1, 1000);
      event(kept);
      if (event !== between[2][1]) expect(kept.drag(2, 900)).toEqual([1100, 1000, 900, 0]);
      kept.close();
    });
  test.each(['its own worker', 'a shared pool'])('comes back with the block through the client and %s', async (kind) => {
    const pooled = kind !== 'its own worker';
    const create = () => {
      const guests = createGuests(engine);
      const worker = {
        postMessage: (data: Request & { id: number; seq: number; request: Request }) =>
          setTimeout(() => {
            const { id, seq, request } = data;
            const reply = pooled ? { id, seq, reply: guests.run(id, request, true) } : guests.run(0, data);
            worker.onmessage?.({ data: structuredClone(reply) });
          }),
        terminate: () => undefined,
        onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
      };
      return worker as unknown as Worker;
    };
    const pool = pooled ? createWorkerPool({ size: 1, mode: 'inline', create }) : undefined;
    let shown: Frame | undefined;
    const phases: string[] = [];
    const failed = vi.fn();
    const session = connect(create, (frame) => (shown = frame), failed, {
      pool,
      onPhase: (phase) => phases.push(phase),
    });
    const values = () => {
      const node = shown?.nodes[0];
      return node?.type === 'view' ? node.items[0].series?.[0][1] : undefined;
    };
    for (const p of compileAnswerUi(
      `:::jsx\nfunction Answer() {\n${pay}; const [n, setN] = useState(0)\nreturn <stack>\n${chart(whole + total)}\n<stack>${slider}</stack>\n</stack>\n}\n:::`
    ))
      session.install(p);
    await session.whenFrame(2);
    session.input(0, viewChart(0, 0, 2700));
    await vi.waitFor(() => expect(values()?.[0]).toBe(2700));
    // Refused, and then the block leaves the screen.
    session.input(1, viewChange(1, 9));
    session.suspend();
    await vi.waitFor(() => expect(phases.at(-1)).toBe('suspended'));
    session.resume();
    session.input(0, viewChart(0, 0, 1200));
    await vi.waitFor(() => expect(values()).toEqual([1200, 800, 600, 400]));
    expect(phases).toContain('restoring');
    expect(failed).not.toHaveBeenCalled();
    session.dispose();
    pool?.dispose();
  });
  const other = '; const [b, setB] = useState([10, 20, 30])';
  const second = '<chart kind="bar" label="Hours" labels={["a", "b", "c"]} values={b} total={60} step={1} onChange={(i, v, all) => setB(all)} />';
  test.each([
    ['one part', `<stack>${chart(whole + total)}${second}</stack>`],
    ['two parts', chart(whole + total) + '\n' + second],
    ['one name', `<stack>${chart(whole + total)}${second.replace('Hours', 'Costs')}</stack>`],
  ])('is apart for each of two charts in %s', (_, body) => {
    const d = desk(pay + other, body);
    d.drag(0, 2990);
    d.drag(0, 15, 1);
    expect(d.drag(0, 1200)).toEqual([1200, 800, 600, 400]);
    d.suspend();
    expect(d.drag(0, 10, 1)).toEqual([10, 20, 30]);
    d.close();
  });
  test('is kept when other parts of the answer draw the same edit first', () => {
    const shown = '<text>{"Rent " + list[0]}</text>';
    const d = desk(pay + other, [shown, chart(whole + total), shown, second, shown].join('\n'));
    d.drag(0, 1500);
    d.drag(1, 1000);
    d.suspend();
    expect(d.drag(2, 900)).toEqual([1100, 1000, 900, 0]);
    expect(d.drag(2, 500)).toEqual([1500, 1000, 500, 0]);
    d.close();
  });
  test('follows its chart when the name, the place or the page changes', () => {
    const d = desk(
      pay + other + '; const [on, setOn] = useState(true); const [more, setMore] = useState(false)',
      `<stack>{more && ${second}}{on && ${chart(whole + total).replace('label="Costs"', 'label={"Costs, stall $" + list[0]}')}}</stack>
<row><button onPress={() => setOn(!on)}>Page</button><button onPress={() => setMore(!more)}>More</button></row>`
    );
    d.drag(0, 2990);
    d.press('More');
    d.press('Page');
    d.suspend();
    d.press('Page');
    expect(d.drag(0, 1200, 1)).toEqual([1200, 800, 600, 400]);
    d.close();
  });
  test('does not count a value the program did not take', () => {
    const d = desk(pay, chart('values={list} onChange={(i, v, all) => { if (v < 2000) setList(all) }}' + total));
    d.drag(0, 1500);
    d.drag(1, 1000);
    expect(d.drag(2, 2100)).toEqual([1500, 1000, 300, 200]);
    expect(d.drag(3, 600)).toEqual([1400, 1000, 0, 600]);
    d.close();
  });
  test('goes on where it was when the program draws something else instead', () => {
    const d = desk(
      pay + '; const [n, setN] = useState(0)',
      `<stack>${chart('values={list} onChange={(i, v, all) => { setN(n + 1); if (v < 2000) setList(all) }}' + total)}<text>{"Moves: " + n}</text></stack>`
    );
    d.drag(0, 1500);
    d.drag(1, 1000);
    expect(d.drag(2, 2100)).toEqual([1500, 1000, 300, 200]);
    expect(d.drag(2, 900)).toEqual([1100, 1000, 900, 0]);
    d.close();
  });
  test('is out of reach of the program and adds nothing to one without a total', () => {
    const plain = desk(pay, chart(whole));
    plain.send(0, viewChart(0, 1, 900));
    expect(Object.keys(plain.mark())).toEqual(['version', 'revision', 'state']);
    plain.close();
    const d = desk(pay, chart(whole + total));
    d.drag(0, 1500);
    expect(d.mark().state).toEqual([[1500, 670, 500, 330]]);
    expect(d.mark().totals).toEqual([
      { node: 0, title: 'Costs', nth: 0, at: 0, set: [], base: [1200, 800, 600, 400], last: [1500, 670, 500, 330] },
    ]);
    for (const name of ['totals', 'charts', 'asked', 'given'])
      expect(() => desk(pay, `<text>{${name}.length}</text>`)).toThrow();
    d.close();
  });
  test('is checked before it is taken back', () => {
    const d = desk(pay, chart(whole + total));
    d.drag(0, 1500);
    d.drag(1, 1000);
    const mark = JSON.parse(JSON.stringify(d.mark()));
    const [memo] = mark.totals;
    const refused = (totals: unknown) => {
      const guest = engine.open();
      expect(() => guest.restore({ ...mark, totals }, d.programs), JSON.stringify(totals)).toThrow();
      guest.dispose();
    };
    for (const change of [
      { node: 1 },
      { node: -1 },
      { nth: 0.5 },
      { title: '' },
      { at: 4 },
      { at: 0 },
      { set: [4] },
      { set: [0, 0] },
      { base: [1, 2] },
      { last: [1, 2, 3, 1e12] },
      { last: [1, 2, 3, null] },
      { base: [] , last: [] },
      { more: 1 },
    ])
      refused([{ ...memo, ...change }]);
    refused([memo, memo]);
    refused(Array.from({ length: 17 }, (_, i) => ({ ...memo, title: 'T' + i })));
    refused('x');
    // What it holds is data: a chart that has other values starts over.
    d.suspend((m) => ({ ...(m as object), totals: [{ ...memo, last: [1, 2, 3, 4] }] }));
    expect(d.drag(2, 900)).toEqual([1170, 780, 900, 150]);
    d.close();
  });
  test('stays small however many charts there are', () => {
    const d = desk(
      'const [all, setAll] = useState(Array.from({ length: 200 }, () => 10))',
      `<stack>{Array.from({ length: 20 }, (_, k) => <chart kind="bar" label={"C" + "x".repeat(k + 1)} labels={["A", "B", "C"]} values={all.slice(k * 3, k * 3 + 3)} total={30} step={1} onChange={(i, v, now) => setAll(all.map((x, j) => j >= k * 3 && j < k * 3 + 3 ? now[j - k * 3] : x))} />)}</stack>`
    );
    for (let k = 0; k < 20; k++) d.drag(0, 30, k);
    expect(d.mark().totals).toHaveLength(16);
    d.suspend();
    expect(d.drag(0, 10, 19)).toEqual([10, 10, 10]);
    d.close();
    const wide = desk(
      'const [n, setN] = useState(0); const [list, setList] = useState(Array.from({ length: 128 }, () => 10.125))',
      `<stack>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((k) => k >= n && k < n + 3).map((k) => <chart kind="bar" label={"C" + k} labels={list.map((x, i) => "" + i)} values={list.map((x) => x + k)} total={1296 + 128 * k} step={0.001} onChange={(i, v, now) => setList(now.map((x) => x - k))} />)}<button onPress={() => setN(n + 1)}>Next</button></stack>`
    );
    for (let k = 0; k < 7; k++) {
      expect(wide.drag(k, 20.5)?.[k]).toBe(20.5);
      wide.press('Next');
    }
    // Eight times 128 parts at most.
    wide.drag(7, 20.5, 1);
    wide.drag(8, 20.5, 2);
    const { totals = [] } = wide.mark();
    expect(totals.map((memo) => memo.title)).toEqual(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C8', 'C9']);
    wide.suspend();
    wide.close();
  });
});
test('the most parts a chart can have still answer within one event', () => {
  const { guest, drag } = open(
    'const [list, setList] = useState(Array.from({ length: 120 }, () => 10))',
    chart(whole + ' total={1200} step={0.1}', 'bar', 'list.map((v, i) => "P" + i)')
  );
  let list: number[] = [];
  for (let i = 0; i < 120; i++) list = drag(i, i % 3 ? 12.5 : 3);
  expect(list[119]).toBe(12.5);
  expect(sum(list)).toBeCloseTo(1200, 6);
  guest.dispose();
});
