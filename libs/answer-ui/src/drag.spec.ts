import { beforeAll, describe, expect, test, vi } from 'vitest';
import { connect } from './client';
import { clock as time, limits } from './clock';
import { compileAnswerUi } from './compiler-api';
import { createFrameDelivery } from './delivery';
import { createGuests, type Request } from './guests';
import { viewChange, viewChart, viewKey, viewPointer } from './primitives';
import { acceptsInput, mergeUpdate, validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';
import { describeFrame } from './view/settings-report';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const wrap = (state: string, body: string) =>
  `:::jsx\nfunction Answer() {\n${state}\nreturn <stack>\n${body}\n</stack>\n}\n:::`;
function open(state: string, body: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(wrap(state, body));
  const frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
  return {
    guest,
    frame,
    send: (code: number) => guest.input(programs.length, 0, code),
    state: () => guest.checkpoint().state,
  };
}
const knob = (props: string, round = 'Math.round(@)') =>
  [
    'const [v, setV] = useState(50)',
    `<svg width={360} height={60} label="Track">
      <line x1={40} y1={30} x2={340} y2={30} stroke="muted" />
      <circle cx={40 + v * 3} cy={30} r={12} label="Handle" fill="signal" ${props} onDrag={x => setV(${round.replace('@', '(x - 40) / 3')})} />
    </svg>`,
  ] as const;
const right = viewKey(2, 'ArrowRight');

describe('a shape with onDrag', () => {
  test('takes a place in the drawing, inside its limits', () => {
    const { guest, frame, send, state } = open(...knob('dragX={[40, 340]}'));
    expect(frame.nodes[0]).toMatchObject({
      items: [{}, {}, { drag: true, dragX: [40, 340] }],
    });
    send(viewPointer(2, 'move', 100, 9));
    expect(state()).toEqual([20]);
    send(viewPointer(2, 'move', 360, 0));
    expect(state()).toEqual([100]);
    expect(acceptsInput(frame.nodes[0], viewPointer(2, 'move', 361, 0))).toBe(false);
    expect(acceptsInput(frame.nodes[0], viewPointer(1, 'move', 9, 9))).toBe(false);
    guest.dispose();
  });
  test('moves by one value, however the program rounds the place', () => {
    for (const [round, next] of [
      ['Math.round(@)', 51],
      ['25 * Math.round(@ / 25)', 75],
      ['10 * Math.floor(@ / 10)', 60],
    ] as const) {
      const { guest, send, state } = open(...knob('dragX={[40, 340]}', round));
      send(right);
      expect(state()).toEqual([next]);
      guest.dispose();
    }
  });
  test('answers every key of a slider along one axis and stops at the ends', () => {
    const { guest, send, state } = open(...knob('dragX={[40, 340]}'));
    for (const [key, value] of [
      ['End', 100],
      ['ArrowRight', 100],
      ['ArrowDown', 99],
      ['PageDown', 89],
      ['Home', 0],
      ['ArrowUp', 1],
      ['PageUp', 11],
    ] as const) {
      send(viewKey(2, key));
      expect([key, ...state()]).toEqual([key, value]);
    }
    guest.dispose();
  });
  test('goes anywhere in the drawing without limits, and never out of it', () => {
    const { guest, send, state } = open(
      'const [x, setX] = useState(50); const [y, setY] = useState(50)',
      '<svg width={200} height={100} label="Board"><rect x={x} y={y} width={40} height={20} label="Card" fill="ink" onDrag={(a, b) => { setX(a); setY(b) }} /></svg>'
    );
    send(viewPointer(1, 'move', 200, 100));
    expect(state()).toEqual([160, 80]);
    send(viewKey(1, 'ArrowUp'));
    send(viewKey(1, 'ArrowLeft'));
    expect(state()).toEqual([159, 79]);
    // Either end of two axes would be a guess.
    expect(send(viewKey(1, 'Home')).nodes).toHaveLength(1);
    expect(state()).toEqual([159, 79]);
    guest.dispose();
  });
  test('only one axis has limits, so the other stands still', () => {
    const { guest, send, state } = open(
      'const [x, setX] = useState(50); const [y, setY] = useState(50)',
      '<svg width={200} height={100} label="Board"><circle cx={x} cy={y} r={9} label="Moon" fill="ink" dragY={[80, 20]} onDrag={(a, b) => { setX(a); setY(b) }} /></svg>'
    );
    send(viewPointer(1, 'move', 150, 90));
    expect(state()).toEqual([50, 80]);
    // Up is more, as on any upright slider.
    send(viewKey(1, 'End'));
    expect(state()).toEqual([50, 20]);
    guest.dispose();
  });
  test('goes round a circle one step a press, or stands still', () => {
    for (const radius of [50, 80, 110])
      for (const by of [1, 5, 45]) {
        const { guest, send, state } = open(
          'const [v, setV] = useState(0); const [n, setN] = useState(0)',
          `<svg width={300} height={300} label="Dial"><circle cx={150 + ${radius} * Math.cos(v * Math.PI / 180)} cy={150 - ${radius} * Math.sin(v * Math.PI / 180)} r={9} label="Hand" fill="ink"
            onDrag={(x, y) => { setV(${by} * Math.round(Math.atan2(150 - y, x - 150) * 180 / Math.PI / ${by})); setN(n + 1) }} /></svg>`
        );
        const press = (key: string) => {
          send(viewKey(1, 'Arrow' + key));
          return state();
        };
        // It is as far right as it goes.
        expect(press('Right')).toEqual([0, 0]);
        expect([press('Left'), press('Left'), press('Right')]).toEqual([[by, 1], [2 * by, 2], [by, 3]]);
        send(viewPointer(1, 'move', 150, 0));
        expect([state(), press('Up'), press('Down')]).toEqual([[90, 4], [90, 4], [90 - by, 5]]);
        guest.dispose();
      }
  });
  test('moves by key when its handler sets something else, which happens once', () => {
    for (const [also, seen] of [['setN(n + 1)', [1, 2]], ['setN("moved")', ['moved', 'moved']], ['setN(x)', [47, 63]]] as const) {
      const { guest, send, state } = open(
        'const [v, setV] = useState(50); const [n, setN] = useState(0)',
        `<svg width={360} height={60} label="Track"><circle cx={40 + v * 3} cy={30} r={12} label="Handle" fill="ink" dragX={[40, 340]}
          onDrag={x => { ${also}; setV(10 * Math.round((x - 40) / 30)) }} /></svg>`
      );
      send(viewKey(1, 'ArrowRight'));
      const first = state();
      send(viewKey(1, 'ArrowRight'));
      expect([first, state()].map(([v]) => v)).toEqual([60, 70]);
      if (also !== 'setN(x)') expect([first, state()].map(([, n]) => n)).toEqual(seen);
      send(viewKey(1, 'End'));
      const end = state();
      expect(send(viewKey(1, 'ArrowRight')).nodes).toHaveLength(1);
      expect([end[0], state()]).toEqual([100, end]);
      guest.dispose();
    }
  });
  test('goes from place to place on a board of few', () => {
    const { guest, send, state } = open(
      'const [x, setX] = useState(50); const [lane, setLane] = useState(0)',
      '<svg width={200} height={300} label="Lanes"><circle cx={x} cy={50 + lane * 100} r={9} label="Card" fill="ink" onDrag={(a, b) => { setX(a); setLane(Math.min(2, Math.max(0, Math.round((b - 50) / 100)))) }} /></svg>'
    );
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) send(viewKey(1, key));
    expect(state()).toEqual([49, 1]);
    guest.dispose();
    const two = open(...knob('dragX={[40, 340]}', '100 * Math.round(@ / 100)'));
    two.send(viewKey(2, 'ArrowLeft'));
    two.send(right);
    expect(two.state()).toEqual([100]);
    two.send(viewKey(2, 'ArrowLeft'));
    expect(two.state()).toEqual([0]);
    two.guest.dispose();
  });
  test('leaves a clock of the answer alone while it tries places', () => {
    const { guest, send, state } = open(
      'const [v, setV] = useState(50); const [n, setN] = useState(0); useEffect(() => clock.every(100, () => setN(a => a + 1)), [])',
      '<svg width={360} height={60} label="Track"><circle cx={40 + v * 3} cy={30} r={12} label="Handle" fill="ink" dragX={[40, 340]} onDrag={x => { setN(n + 10); setV(50 * Math.round((x - 40) / 150)) }} /></svg>'
    );
    const [clock] = guest.clocks();
    send(viewKey(1, 'ArrowRight'));
    expect(guest.clocks()).toEqual([clock]);
    guest.tick(1, clock.id);
    expect(state()).toEqual([100, 11]);
    guest.dispose();
  });
  test('moves by key wherever it can be dragged, however much there is to draw', () => {
    const curve =
      `<polyline stroke="muted" points={Array.from({ length: 100 }, (_, i) => [i, 50 + Array.from({ length: 140 }, (_, k) => Math.sin(k * (i + x))).reduce((a, b) => a + b, 0) / 140])} />`;
    const drawing = (cx: string, limits: string) =>
      `<svg width={600} height={100} label="Track">${curve}<circle cx={${cx}} cy={50} r={9} label="Handle" fill="ink" ${limits} onDrag={a => setX(a)} /></svg>`;
    // However slow this computer is.
    const { ms } = limits.event;
    limits.event.ms = 60_000;
    const snap = open('const [x, setX] = useState(300)', drawing('Math.round(x / 50) * 50', 'dragX={[0, 600]}'));
    const place = (frame: Frame) =>
      frame.nodes[0].type === 'view' && frame.nodes[0].items[2].cx;
    expect(place(snap.send(viewKey(2, 'ArrowRight')))).toBe(350);
    expect(place(snap.send(viewKey(2, 'ArrowLeft')))).toBe(300);
    snap.guest.dispose();
    const end = open('const [x, setX] = useState(300)', drawing('Math.min(300, x)', ''));
    expect(end.guest.inputMessage(1, 0, viewKey(2, 'ArrowRight'))).toEqual({ revision: 1, indices: [], nodes: [] });
    expect(end.state()).toEqual([300]);
    limits.event.ms = ms;
    end.guest.dispose();
  }, 30_000);
  test('a key has one time limit for all the places it tries', () => {
    const { guest, state } = open(
      'const [x, setX] = useState(300)',
      '<svg width={600} height={60} label="Track"><circle cx={Math.min(300, x)} cy={30} r={9} label="Handle" fill="ink" onDrag={a => setX(a)} /></svg>'
    );
    const frozen = time.now;
    let now = 0;
    time.now = () => (now += 300);
    try {
      expect(guest.inputMessage(1, 0, viewKey(1, 'ArrowRight'))).toEqual({ type: 'rejected', revision: 1, index: 0 });
    } finally {
      time.now = frozen;
    }
    expect(state()).toEqual([300]);
    guest.dispose();
  });
  test('a key redraws all that its last place changed, and nothing of the others', () => {
    const setup = 'const [x, setX] = useState(50); const [n, setN] = useState(0); const list = [x > 50, n]; const far = x >= 60';
    const body = `<text>{list.join(" ") + (far ? " far" : "")}</text>
      <text>{x === 52 ? "between" : "still"}</text>
      <svg width={200} height={60} label="Track"><circle cx={Math.round(x / 50) * 50} cy={30} r={9} label="Handle" fill="ink" dragX={[0, 200]} onDrag={a => { setX(a); setN(n + 1) }} /></svg>`;
    const { guest } = open(setup, body);
    const press = (key: string) => guest.inputMessage(3, 2, viewKey(1, key));
    const redrawn = () => {
      const copy = engine.open();
      const frame = copy.restore(guest.checkpoint(), compileAnswerUi(wrap(setup, body)));
      copy.dispose();
      return frame;
    };
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowRight']) {
      const before = redrawn();
      const patch = press(key);
      if (!('indices' in patch)) throw Error('Expected an update');
      expect(patch.indices).toEqual(key === 'ArrowLeft' && patch.nodes.length === 0 ? [] : [0, 2]);
      expect(mergeUpdate(before, patch)).toEqual(redrawn());
    }
    expect(guest.checkpoint().state[1]).toBe(4);
    guest.dispose();
  });
  test('a key with nowhere to go changes nothing', () => {
    const { guest, send, state } = open(
      `const [x, setX] = useState(280); const [most, setMost] = useState(9); const [y, setY] = useState(8); const [t, setT] = useState(0);
      useEffect(() => clock.every(100, () => setT(t => t + 1)), [x]);
      useEffect(() => clock.every(200, () => setT(t + 100)), [[x]])`,
      `<stack>
        <svg width={600} height={60} label="Track"><circle cx={Math.min(300, x)} cy={30} r={9} label="Handle" fill="ink" onDrag={a => { setX(a); setT(t + 1) }} /></svg>
        <input type="range" label="Most" min={0} max={9} value={most} onChange={setMost} />
        <input type="range" label="Y" min={0} max={most} value={y} onChange={setY} />
      </stack>`
    );
    send(viewPointer(2, 'move', 300, 30));
    send(viewChange(3, 5));
    expect(state()).toEqual([300, 5, 5, 1]);
    const clocks = guest.clocks();
    for (let i = 0; i < 3; i++) {
      expect(guest.inputMessage(1, 0, viewKey(2, 'ArrowRight'))).toEqual({ revision: 1, indices: [], nodes: [] });
      expect(guest.clocks()).toEqual(clocks);
    }
    // The control that was in use still is, so what it pushed comes back.
    send(viewChange(3, 9));
    expect(state()).toEqual([300, 9, 8, 1]);
    // One that moves starts the clocks that depend on it, once.
    const [before] = guest.clocks();
    send(viewKey(2, 'ArrowLeft'));
    expect(state()).toEqual([299, 9, 8, 2]);
    expect(guest.clocks()[0].id).toBeGreaterThan(before.id);
    const [, second] = guest.clocks();
    send(viewKey(2, 'ArrowUp'));
    expect(guest.clocks()[1]).toEqual(second);
    guest.tick(1, second.id);
    expect(state()).toEqual([299, 9, 8, 102]);
    guest.dispose();
  });
  test('is not for a whole drawing, which still takes a pointer and keys', () => {
    const [state, body] = knob('');
    expect(() => open(state, body.replace('label="Track"', 'label="Track" onDrag={x => setV(x)}'))).toThrow();
    const { guest, send, state: now } = open(state, body.replace('label="Track"', 'label="Track" onPointer={x => setV(x)} onKey={() => setV(7)}'));
    send(viewPointer(0, 'down', 20, 9));
    expect(now()).toEqual([20]);
    send(viewKey(0, 'Enter'));
    expect(now()).toEqual([7]);
    guest.dispose();
  });
  test('needs a name and one meaning', () => {
    const [state, body] = knob('');
    expect(() => compileAnswerUi(wrap(state, body.replace('label="Handle"', '')))).toThrow(/needs a label/);
    expect(() => open(state, body.replace('onDrag', 'onPress={() => setV(1)} onDrag'))).toThrow(
      expect.objectContaining({ cause: 'Use onDrag or onPress, not both' })
    );
    expect(() => open(state, body.replace('onDrag', 'onPointer={x => setV(x)} onDrag'))).toThrow();
    expect(() => compileAnswerUi(wrap(state, body.replace('<line', '<line onDrag={setV}')))).toThrow();
    for (const extra of [{ dragX: [1] }, { dragX: [2, 1] }, { drag: false }])
      expect(() =>
        validateFrame({
          revision: 1,
          nodes: [{ type: 'view', items: [
            { tag: 'svg', depth: 0, width: 9, height: 9, label: 'B' },
            { tag: 'circle', depth: 1, cx: 1, cy: 1, r: 1, label: 'H', drag: true, ...extra },
          ] }],
        })
      ).toThrow();
  });
  test('is reported as a setting in the words the person was given', () => {
    const { guest, frame } = open(...knob('dragX={[40, 340]} display={v + " kg"}'));
    expect(describeFrame(frame).controls).toEqual([{ label: 'Handle', value: '50 kg' }]);
    guest.dispose();
    const plain = open(...knob('dragX={[40, 340]}'));
    expect(describeFrame(plain.frame).controls).toEqual([
      { label: 'Handle', value: '50% of the way along its range (a position, not an amount)' },
    ]);
    plain.guest.dispose();
  });
  test('without words of its own is reported as a position, never as a bare number', () => {
    const report = (limits: string) => {
      const { guest, frame } = open(
        'const [x, setX] = useState(60); const [y, setY] = useState(20)',
        `<svg width={200} height={100} label="Board"><circle cx={x} cy={y} r={9} label="Foot" fill="ink" ${limits} onDrag={(a, b) => { setX(a); setY(b) }} /></svg>`
      );
      guest.dispose();
      return describeFrame(frame).controls[0].value;
    };
    expect([report('dragX={[0, 100]}'), report('dragY={[0, 100]}'), report('')]).toEqual([
      '60% of the way along its range (a position, not an amount)',
      '80% of the way up its range (a position, not an amount)',
      '30% of the way across and 80% of the way up (a position, not an amount)',
    ]);
  });
});

const bars = (props: string, seed = '[10, 20, 30]') =>
  [
    `const [list, setList] = useState(${seed})`,
    `<chart kind="bar" label="Hours" labels={["a", "b", "c"]} values={list} ${props} onChange={(i, value) => setList(list.map((v, k) => k === i ? value : v))} />`,
  ] as const;
describe('a chart with onChange', () => {
  test('hands over the position and the value on a step', () => {
    const { guest, frame, send, state } = open(...bars('min={0} max={40} step={2.5}'));
    send(viewChart(0, 1, 27.5));
    expect(state()).toEqual([[10, 27.5, 30]]);
    const accepts = (at: number, value: number) =>
      acceptsInput(frame.nodes[0], viewChart(0, at, value));
    expect([accepts(2, 40), accepts(3, 40), accepts(1, 41), accepts(1, -2.5), accepts(1, 26)]).toEqual([true, false, false, false, false]);
    expect(describeFrame(frame).controls).toEqual([
      { label: 'Hours', value: '10, 20, 30' },
    ]);
    guest.dispose();
  });
  test('finds round limits when the program gives none', () => {
    const { guest, frame } = open(...bars('', '[0.1, 0.25, 0.3]'));
    expect(frame.nodes[0]).toMatchObject({ items: [{ min: 0, max: 0.5, step: 0.005 }] });
    guest.dispose();
    const signed = open(...bars('', '[-12, 0, 100]'));
    expect(signed.frame.nodes[0]).toMatchObject({ items: [{ min: -20, max: 200, step: 2 }] });
    signed.guest.dispose();
    const whole = open(...bars('min={0} max={12}'));
    expect(whole.frame.nodes[0]).toMatchObject({ items: [{ step: 1 }] });
    whole.guest.dispose();
  });
  test('keeps the limits it found until the program goes past them', () => {
    const [state, body] = bars('', '[10, 20, 45]');
    const all = `<stack>${body}<button onPress={() => setList([10, 20, 700])}>More</button><button onPress={() => setList([])}>None</button></stack>`;
    const { guest, send } = open(state, all);
    const limits = ({ nodes: [node] }: Frame) =>
      node.type === 'view' && [node.items[1].min, node.items[1].max, node.items[1].step];
    for (const value of [50, 1, 50]) expect(limits(send(viewChart(1, 2, value)))).toEqual([0, 50, 1]);
    // An edit that cannot be drawn starts the guest over, as does a return to the page.
    const shown = send(4);
    expect(limits(shown)).toEqual([0, 50, 1]);
    const copy = engine.open();
    const programs = compileAnswerUi(wrap(state, all));
    expect(copy.restore(guest.checkpoint(), programs, shown)).toEqual(shown);
    copy.dispose();
    expect(limits(send(viewChart(1, 0, 3)))).toEqual([0, 50, 1]);
    expect(limits(send(3))).toEqual([0, 1000, 10]);
    expect(limits(send(viewChart(1, 2, 50)))).toEqual([0, 1000, 10]);
    guest.dispose();
  });
  test('comes back to the page with the limits it had', async () => {
    const [state, body] = bars('', '[10, 20, 45]');
    const frames: Frame[] = [];
    const failed = vi.fn();
    const phases: string[] = [];
    const session = connect(
      () => {
        const guests = createGuests(engine);
        const worker = {
          postMessage: (data: Request) =>
            queueMicrotask(() => worker.onmessage?.({ data: guests.run(0, data) })),
          terminate: () => undefined,
          onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
        };
        return worker as unknown as Worker;
      },
      (frame) => frames.push(frame),
      failed,
      { onPhase: (phase) => phases.push(phase) }
    );
    for (const program of compileAnswerUi(wrap(state, body))) session.install(program);
    await session.whenFrame(1);
    session.input(0, viewChart(0, 2, 50));
    await vi.waitFor(() => expect(frames).toHaveLength(2));
    session.suspend();
    await vi.waitFor(() => expect(phases.at(-1)).toBe('suspended'));
    session.input(0, viewChart(0, 0, 3));
    await vi.waitFor(() => expect(frames).toHaveLength(3));
    expect(failed).not.toHaveBeenCalled();
    expect(frames[2].nodes[0]).toMatchObject({ items: [{ max: 50, series: [['', [3, 20, 50]]] }] });
    session.dispose();
  });
  test('takes no more than one place in the report of settings', () => {
    const { guest, frame } = open(
      'const [list, setList] = useState(Array.from({ length: 24 }, (_, i) => i)); const [x, setX] = useState(20)',
      '<chart kind="bar" label="Use" labels={list.map((v, i) => i + ":00")} values={list} onChange={(i, v) => setList(list.map((o, k) => k === i ? v : o))} /><input type="range" label="Price" value={x} onChange={setX} />'
    );
    expect(describeFrame(frame).controls).toEqual([
      { label: 'Use', value: Array.from({ length: 24 }, (_, i) => i).join(', ') },
      { label: 'Price', value: 20 },
    ]);
    guest.dispose();
  });
  test('widens limits its own values pass', () => {
    const { guest, frame } = open(...bars('min={15} max={25}'));
    expect(frame.nodes[0]).toMatchObject({ items: [{ min: 10, max: 30 }] });
    guest.dispose();
  });
  test('stands still without one, or with values too large to send', () => {
    for (const [state, body] of [
      bars('min={0} max={40}').map((s) => s.replace(/onChange=.*\}/, '')),
      bars('min={0}', '[1, 2, 3e9]'),
    ]) {
      const { guest, frame } = open(state, body);
      const node = frame.nodes[0];
      if (node.type !== 'view') throw Error('Expected a view');
      expect(node.items[0]).not.toHaveProperty('change');
      expect(node.items[0]).not.toHaveProperty('min');
      expect(acceptsInput(node, viewChart(0, 0, 1))).toBe(false);
      guest.dispose();
    }
  });
  test('rejects a frame whose limits do not fit', () => {
    const item = { tag: 'chart', depth: 0, kind: 'bar', label: 'P', labels: ['a'], series: [['', [5]]], change: true, min: 0, max: 9, step: 1 };
    const frame = (extra: object) => () =>
      validateFrame({ revision: 1, nodes: [{ type: 'view', items: [{ ...item, ...extra }] }] });
    expect(frame({})).not.toThrow();
    for (const extra of [{ max: 4 }, { min: undefined }, { step: undefined }])
      expect(frame(extra)).toThrow();
  });
});

test('one bar at a time: moves of the same one replace each other', () => {
  const { guest, frame } = open(...bars('min={0} max={40}'));
  const delivery = createFrameDelivery(() => undefined);
  delivery.publish(frame);
  for (const [at, value] of [[0, 11], [0, 12], [1, 21], [0, 13], [0, 14]])
    delivery.enqueue(0, viewChart(0, at, value));
  expect(Array.from({ length: 4 }, () => delivery.take()?.[1])).toEqual([
    viewChart(0, 0, 12),
    viewChart(0, 1, 21),
    viewChart(0, 0, 14),
    undefined,
  ]);
  guest.dispose();
});
test('an answer to a drag that changes nothing is still told', () => {
  // The page shows the shape in the hand, so it has to hear where it is.
  const shown: unknown[] = [];
  const delivery = createFrameDelivery((next) => shown.push(next));
  const frame = validateFrame({
    revision: 1,
    nodes: [{ type: 'view', items: [
      { tag: 'svg', depth: 0, width: 90, height: 90, label: 'B' },
      { tag: 'circle', depth: 1, cx: 1, cy: 1, r: 1, label: 'Ball', drag: true },
      { tag: 'circle', depth: 1, cx: 9, cy: 9, r: 1, label: 'Lamp', press: true },
    ] }],
  });
  delivery.publish(frame);
  for (const code of [viewPointer(1, 'move', 20, 1), 3]) {
    delivery.enqueue(0, code);
    delivery.take();
    delivery.publish(delivery.reconcile(frame, true));
  }
  expect(shown).toHaveLength(3);
  expect(shown[1]).not.toBe(frame);
  expect(shown[1]).toEqual(frame);
  // A press shows nothing before its answer.
  expect(shown[2]).toBe(frame);
});
test('a handle named after its value keeps the moves already queued', () => {
  const frame = (label: string, extra: object[] = []) =>
    validateFrame({
      revision: 1,
      nodes: [{ type: 'view', items: [
        { tag: 'svg', depth: 0, width: 90, height: 90, label: 'B' },
        ...extra,
        { tag: 'circle', depth: 1, cx: 1, cy: 1, r: 1, label, drag: true },
      ] }],
    });
  const delivery = createFrameDelivery(() => undefined);
  delivery.publish(frame('Angle 10'));
  delivery.enqueue(0, viewPointer(1, 'move', 20, 1));
  delivery.reconcile(frame('Angle 15'), true);
  expect(delivery.take()).toEqual([0, viewPointer(1, 'move', 20, 1)]);
});
test('a chart pushes the limits of a range and lets it come back', () => {
  const { guest, send, state } = open(
    'const [list, setList] = useState([30]); const [x, setX] = useState(20)',
    '<stack><chart kind="bar" label="Room" labels={["a"]} values={list} min={0} max={40} onChange={(i, v) => setList([v])} /><input type="range" label="X" min={0} max={list[0]} value={x} onChange={setX} /></stack>'
  );
  send(viewChart(1, 0, 5));
  expect(state()).toEqual([[5], 5]);
  send(viewChart(1, 0, 35));
  expect(state()).toEqual([[35], 20]);
  guest.dispose();
});
