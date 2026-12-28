import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import bounce from '../demo/bounce.txt?raw';
import bounceToo from '../demo/openai-bounce.txt?raw';
import rhythm from '../demo/openai-rhythm.txt?raw';
import stopwatch from '../demo/stopwatch.txt?raw';
import type { AnswerUiNode, Frame, ViewItem } from './api';
import { connect } from './client';
import { compileAnswerUi } from './compiler-api';
import { createFlashGuard } from './flash';
import { mergeUpdate, validateFrame, type Update } from './protocol';
import { createRuntime } from './runtime';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const stack: ViewItem = { tag: 'stack', depth: 0 };
const button: ViewItem = { tag: 'button', depth: 1, text: 'Go', press: true };
const card = (more: Partial<ViewItem> = {}): ViewItem => ({
  tag: 'box',
  depth: 1,
  ...more,
});
const words = (text: string, depth = 2): ViewItem => ({
  tag: 'text',
  depth,
  text,
});
const board = (...shapes: Partial<ViewItem>[]): ViewItem[] => [
  { tag: 'svg', depth: 1, width: 300, height: 100, label: 'Board' },
  ...shapes.map((p) => ({ tag: 'rect', depth: 2, ...p } as ViewItem)),
];
const pages = (...items: ViewItem[]): AnswerUiNode[] => [
  { type: 'view', items: [stack, button, ...items] },
];

type Draw = (steps: number[], presses: number) => AnswerUiNode[];
/** An answer whose guest counts the steps of each clock, and draws them. */
function play(draw: Draw, periods: number[]) {
  const steps = periods.map(() => 0);
  let presses = 0;
  let running = true;
  const shown: { at: number; frame: Frame }[] = [];
  const worker = {
    postMessage(request: { type: string; id: number }) {
      setTimeout(() => {
        if (request.type === 'tick') steps[request.id - 1]++;
        if (request.type === 'input') presses++;
        const nodes = draw(steps, presses);
        const reply =
          request.type === 'install'
            ? { revision: 1, nodes }
            : { revision: 1, indices: nodes.map((_, i) => i), nodes };
        const clocks = running
          ? periods.map((ms, i) => ({ id: i + 1, ms, place: '0.' + i }))
          : [];
        worker.onmessage?.call(worker, {
          data: { reply, clocks },
        } as MessageEvent);
      }, 2);
    },
    terminate: vi.fn(),
  } as unknown as Worker;
  const failed = vi.fn();
  const session = connect(
    () => worker,
    (frame) => shown.push({ at: performance.now(), frame }),
    failed
  );
  session.install({
    kind: 'init',
    selective: true,
    hooks: true,
    revision: 1,
    source: 'x',
  });
  return {
    shown,
    steps,
    failed,
    session,
    press: () => session.input(0, 2),
    edits: () => presses,
    stop: () => (running = false),
    now: () => draw(steps, presses),
    run: (ms: number) => vi.advanceTimersByTime(ms),
  };
}
type Played = ReturnType<typeof play>;
type Look = (nodes: AnswerUiNode[]) => unknown;
/** The most changes of what `look` sees in any second. */
function changes({ shown }: Pick<Played, 'shown'>, look: Look) {
  const at: number[] = [];
  let last = JSON.stringify(look(shown[0].frame.nodes));
  for (const { at: time, frame } of shown) {
    const next = JSON.stringify(look(frame.nodes));
    if (next !== last) at.push(time);
    last = next;
  }
  return Math.max(
    0,
    ...at.map((end) => at.filter((t) => t > end - 1000 && t <= end).length)
  );
}
const items = (nodes: AnswerUiNode[]) =>
  nodes[0].type === 'view' ? nodes[0].items : [];
const odd = (n: number) => n % 2 === 1;

/** Cards side by side, of which the last one blinks. */
const rowOf = (
  names: string[],
  fill: ViewItem['fill'],
  value?: string
): ViewItem[] => [
  { tag: 'row', depth: 1 },
  ...names.flatMap((name, i): ViewItem[] => [
    { tag: 'box', depth: 2, ...(i === names.length - 1 && { fill }) },
    words(name, 3),
    ...(value ? [{ ...words(value, 3), size: 'large' as const }] : []),
  ]),
];
const long = 'All that is said about it here. '.repeat(20);
const routes: Record<string, (on: boolean) => ViewItem[]> = {
  'the color of a card': (on) => [
    card({ fill: on ? '#000000' : '#ffffff' }),
    words('Now'),
  ],
  'a theme color of a card': (on) => [
    card({ fill: on ? 'ink' : 'paper' }),
    words('Now'),
  ],
  'saturated red': (on) => [
    card({ fill: on ? '#ff0000' : '#7a7a7a' }),
    words('Now'),
  ],
  'a chosen tile': (on) => [
    card({ press: true, label: 'Tile', pressed: on }),
    words('Now'),
  ],
  'a wide button': (on) => [
    { tag: 'button', depth: 1, text: 'Wide', press: true, pressed: on },
  ],
  'a button that is off': (on) => [
    { tag: 'button', depth: 1, text: 'Wide', press: true, disabled: on },
  ],
  'a card that comes and goes': (on) => (on ? [card(), words('Now')] : []),
  'cards that move down': (on) => [
    ...(on ? [words('One', 1), words('Two', 1), words('Three', 1)] : []),
    ...[1, 2, 3, 4].flatMap(() => [card({ fill: 'ink' }), words('Now')]),
  ],
  'cells of a grid': (on) => [
    { tag: 'grid', depth: 1, columns: 8 },
    ...Array.from({ length: 32 }, (_, i): ViewItem[] => [
      { tag: 'box', depth: 2, fill: odd(i) === on ? 'ink' : 'signal' },
      words('x', 3),
    ]).flat(),
  ],
  'a row that comes and goes': (on) => [
    { tag: 'row', depth: 1 },
    ...(on
      ? [{ tag: 'box', depth: 2, fill: 'signal' } as ViewItem, words('Now', 3)]
      : []),
  ],
  'the back of a drawing': (on) =>
    board({ x: 0, y: 0, width: 300, height: 100, fill: on ? 'ink' : 'tint' }),
  'a paler drawing': (on) =>
    board({
      x: 0,
      y: 0,
      width: 300,
      height: 100,
      fill: on ? '#ffffff' : '#c0c0c0',
    }),
  'a shape that jumps': (on) =>
    board({ x: on ? 150 : 0, y: 0, width: 150, height: 100, fill: 'ink' }),
  'shapes that change places': (on) =>
    board(
      { x: on ? 150 : 0, y: 0, width: 150, height: 100, fill: 'ink' },
      { x: on ? 0 : 150, y: 0, width: 150, height: 100, fill: 'signal' }
    ),
  'one shape over another': (on) => {
    const both = [
      { x: 0, y: 0, width: 300, height: 100, fill: 'ink' as const },
      { x: 0, y: 0, width: 300, height: 100, fill: 'paper' as const },
    ];
    return board(...(on ? both : both.reverse()));
  },
  'a circle and its size': (on) =>
    board({ tag: 'circle', cx: 150, cy: 50, r: on ? 50 : 5, fill: 'ink' }),
  'a thick line': (on) =>
    board({
      tag: 'line',
      x1: 0,
      y1: 50,
      x2: 300,
      y2: 50,
      strokeWidth: 16,
      stroke: on ? 'ink' : 'paper',
    }),
  'an outline': (on) =>
    board({
      tag: 'polygon',
      points: [
        [0, 0],
        [300, 0],
        [300, 100],
        [0, 100],
      ],
      fill: on ? 'signal' : 'muted',
    }),
  'the background through a rectangle outline': (on) =>
    board(
      { x: 0, y: 0, width: 300, height: 100, fill: on ? 'ink' : 'paper' },
      { x: 0, y: 0, width: 300, height: 100, outline: true, stroke: 'ink' }
    ),
  'the background through a polygon outline': (on) =>
    board(
      { x: 0, y: 0, width: 300, height: 100, fill: on ? 'ink' : 'paper' },
      { tag: 'polygon', points: [[0, 0], [300, 0], [300, 100], [0, 100]], stroke: 'ink' }
    ),
  'the closing side of a polygon outline': (on) =>
    board({
      tag: 'polygon', stroke: on ? 'ink' : 'paper', strokeWidth: 16,
      points: [[-20, 50], [-20, -20], [320, -20], [320, 50]],
    }),
  'a ring': (on) =>
    board({
      tag: 'sector',
      cx: 150,
      cy: 50,
      r: 50,
      from: on ? 0 : 180,
      to: on ? 180 : 360,
      fill: 'ink',
    }),
  'the size of a drawing': (on) => [
    {
      tag: 'svg',
      depth: 1,
      width: on ? 300 : 3000,
      height: 100,
      label: 'Board',
    },
    { tag: 'rect', depth: 2, x: 0, y: 0, width: 300, height: 100, fill: 'ink' },
  ],
  'beside a drawing': (on) => [
    { tag: 'svg', depth: 1, width: 100, height: 100, label: 'Board' },
    {
      tag: 'rect',
      depth: 2,
      x: -100,
      y: 0,
      width: 90,
      height: 100,
      fill: on ? 'ink' : 'paper',
    },
  ],
  'squares as words': (on) => [words((on ? '⬛' : '⬜').repeat(160), 1)],
  'visible labels of empty cards': (on) => [
    card({ label: (on ? '█' : '░').repeat(60) }),
  ],
  'squares in a drawing': (on) =>
    board(
      ...Array.from({ length: 12 }, (_, i) => ({
        tag: 'text' as const,
        x: 150,
        y: 8 * i + 6,
        text: (on ? '█' : '░').repeat(90),
      }))
    ),
  'a long text that comes and goes': (on) => (on ? [words(long, 1)] : []),
  'letters in a drawing': (on) =>
    board(
      ...Array.from({ length: 14 }, (_, i) => ({
        tag: 'text' as const,
        x: 150,
        y: 7 * i + 6,
        text: 'WORDS '.repeat(20),
        fill: on ? ('#000000' as const) : ('#ffffff' as const),
      }))
    ),
  'dense and thin letters': (on) =>
    Array.from({ length: 4 }, () => ({
      ...words((on ? 'M' : '.').repeat(240), 1),
      size: 'large' as const,
    })),
  flags: (on) => [words((on ? '🇯🇵' : '🇸🇦').repeat(120), 1)],
  // It takes a line of its own below them.
  'a drawing beside cards': (on) => [
    ...rowOf(['Oven', 'Tray'], undefined),
    { tag: 'svg', depth: 2, width: 300, height: 100, label: 'Board' },
    {
      tag: 'circle',
      depth: 3,
      cx: 150,
      cy: 50,
      r: 48,
      fill: on ? '#000000' : '#ffffff',
    },
  ],
  // Small on a wide page. On one of 700 or 640 pixels it is as wide as that.
  'the last of eight cards': (on) =>
    rowOf([...'ABCDEFGH'], on ? '#000000' : '#ffffff', '42'),
  'the last of seven days': (on) =>
    rowOf(
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      on ? '#000000' : '#ffffff'
    ),
  'the names of a chart': (on) => [
    {
      tag: 'chart',
      depth: 1,
      kind: 'bar',
      label: 'Level',
      labels: Array.from({ length: 12 }, () => (on ? '█' : '░').repeat(100)),
      series: [['', Array.from({ length: 12 }, () => 1)]],
    },
  ],
  'the title of a chart': (on) => [
    {
      tag: 'chart',
      depth: 1,
      kind: 'line',
      label: (on ? '█' : '░').repeat(120),
      labels: ['A', 'B'],
      series: [['', [1, 1]]],
    },
  ],
  'the names of metrics': (on) =>
    Array.from({ length: 4 }, () => ({
      tag: 'metric' as const,
      depth: 1,
      label: (on ? '█' : '░').repeat(120),
      text: '1',
    })),
  'the headings of a table': (on) => [
    {
      tag: 'table',
      depth: 1,
      label: 'Level',
      head: Array.from({ length: 2 }, () => (on ? '█' : '░').repeat(240)),
      rows: [['A', 'B']],
    },
  ],
  'histogram bars changing length on the same axis': (on) => [
    {
      tag: 'distribution', depth: 1, label: 'Numbers', kind: 'histogram',
      binStart: 0, binWidth: 1, samples: on ? [0, 0, 0, 0, 1, 2] : [0, 1, 2, 2, 2, 2],
    },
  ],
  'a histogram regrouping the same observations': (on) => [
    {
      tag: 'distribution', depth: 1, label: 'Numbers', kind: 'histogram',
      binStart: 0, binWidth: on ? 2 : 1, samples: [0, 1, 2, 3, 4, 5],
    },
  ],
  'the painted box expanding and collapsing around a fixed median': (on) => [
    {
      tag: 'distribution', depth: 1, label: 'Numbers', kind: 'box',
      samples: on ? [0, 0, 0, 1, 1, 1] : [0, 0.5, 0.5, 0.5, 0.5, 1],
    },
  ],
  'several number line intervals expanding together': (on) =>
    Array.from({ length: 6 }, (_, i): ViewItem => ({
      tag: 'numberline', depth: 1, label: 'Range ' + i, min: -10, max: 10,
      interval: on ? [-10, 10, '[]'] : [-1, 1, '[]'],
    })),
  'the bars of a chart': (on) => [
    {
      tag: 'chart',
      depth: 1,
      kind: 'bar',
      label: 'Level',
      labels: Array.from({ length: 24 }, (_, i) => 'L' + i),
      series: [
        ['', Array.from({ length: 24 }, (_, i) => (i ? (on ? 10 : 0) : 10))],
      ],
    },
  ],  'a path that fills a drawing': (on) =>
    board({ tag: 'path', d: 'M0 0h300v100H0z', fill: on ? 'ink' : 'paper' }),
  'the wide line of an arc': (on) =>
    board({
      tag: 'arc',
      cx: 150,
      cy: 50,
      r: 42,
      from: 0,
      to: 360,
      strokeWidth: 16,
      stroke: on ? 'ink' : 'paper',
    }),
  'a small shape in a group that draws it large': (on) => [
    ...board({ tag: 'g', scale: 30 }),
    { tag: 'rect', depth: 3, x: 0, y: 0, width: 10, height: 3.3, fill: on ? 'ink' : 'paper' },
  ],
  'a shape that a group puts in the drawing': (on) => [
    ...board({ tag: 'g', x: 400, y: -200, rotate: 90, cx: 0, cy: 0 }),
    { tag: 'rect', depth: 3, x: 200, y: 100, width: 100, height: 300, fill: on ? 'ink' : 'paper' },
  ],
  'a callout that says something else': (on) => [
    { tag: 'note', depth: 1, tone: on ? 'bad' : 'good', text: long },
  ],
  'squares in details, which may be open': (on) => [
    { tag: 'details', depth: 1, label: 'More' },
    words((on ? '⬛' : '⬜').repeat(160), 2),
  ],
  'the values of facts': (on) => [
    {
      tag: 'facts',
      depth: 1,
      rows: Array.from({ length: 8 }, () => ['Level', (on ? '█' : '░').repeat(60)]),
    },
  ],
};
test.each(Object.keys(routes))('%s does not flash', (name) => {
  const route = routes[name];
  const played = play(([n]) => pages(...route(odd(n))), [50]);
  played.run(5000);
  expect(played.failed).not.toHaveBeenCalled();
  expect(played.steps[0]).toBeGreaterThan(60);
  const seen = changes(played, items);
  // It still blinks, as fast as is allowed.
  expect(seen).toBeGreaterThanOrEqual(3);
  expect(seen).toBeLessThanOrEqual(6);
  // A flash that ends is over, whatever it ended with.
  const last = played.steps[0];
  played.stop();
  played.run(1200);
  expect(played.steps[0]).toBeLessThanOrEqual(last + 2);
  expect(played.shown.at(-1)?.frame.nodes).toEqual(played.now());
  played.session.dispose();
});

test('parts of a drawing that take turns do not flash either', () => {
  // Each clock has a quarter of about 330 by 990 pixels, and none is too large.
  const strip = (n: number, at: number) => ({
    x: at * 12,
    y: 0,
    width: 12,
    height: 100,
    fill: odd(n) ? ('ink' as const) : ('paper' as const),
  });
  const played = play(
    (steps) => pages(...board(...steps.map(strip))),
    [50, 60, 70, 80]
  );
  played.run(4000);
  const wild = [2, 3, 4, 5].filter(
    (i) => changes(played, (nodes) => items(nodes)[i + 1]?.fill) > 7
  );
  // One of them alone is small enough.
  expect(wild.length).toBeLessThanOrEqual(1);
  played.session.dispose();
});

/** Large by themselves, and always in the same place. */
const parts = [
  'the color of a card',
  'a theme color of a card',
  'saturated red',
  'a chosen tile',
  'a wide button',
  'a button that is off',
  'cells of a grid',
  'the back of a drawing',
  'one shape over another',
  'an outline',
];
// A small generator, so that a failure can be repeated. Three runs of forty
// rounds: one of all of them comes near the time limit on a busy computer.
test.each([7, 77, 777])(
  'any clocks at any pace, with and without a person who presses, from seed %i',
  (start) => {
    let seed = start;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 40; round++) {
      const first = random(parts.length);
      const picked = Array.from({ length: 1 + random(4) }, (_, i) => ({
        // Never the same twice: a view holds only so many items.
        route: routes[parts[(first + 3 * i) % parts.length]],
        ms: 50 + random(300),
        every: 1 + random(3),
      }));
      const pace = [0, 0, 17, 90, 400][random(5)];
      const draws = (steps: number[]) =>
        picked.map(({ route, every }, i) =>
          route(odd(Math.floor(steps[i] / every)))
        );
      const played = play(
        (steps, presses) =>
          pages(...draws(steps).flat(), words('Pressed ' + presses, 1)),
        picked.map(({ ms }) => ms)
      );
      for (let time = 0; time < 3000; time += pace || 100) {
        if (pace) played.press();
        played.run(pace || 100);
      }
      expect(played.failed).not.toHaveBeenCalled();
      let from = 2;
      for (const [i, { length }] of draws([0, 0, 0, 0]).entries()) {
        const seen = changes(played, (nodes) =>
          items(nodes).slice(from, from + length)
        );
        // A press may show what a clock did. Seven turns are three flashes too.
        expect(seen, 'round ' + round + ', part ' + i).toBeLessThanOrEqual(
          pace ? 7 : 6
        );
        from += length;
      }
      played.stop();
      played.run(1500);
      expect(played.shown.at(-1)?.frame.nodes).toEqual(played.now());
      played.session.dispose();
    }
  }
);

test('a press shows at once, and takes no flash with it', () => {
  const route = routes['the color of a card'];
  const played = play(
    ([n], presses) => pages(...route(odd(n)), words('Pressed ' + presses, 1)),
    [50]
  );
  played.run(700);
  for (let i = 1; i <= 40; i++) {
    played.press();
    // The way to the worker and back.
    played.run(5);
    expect(JSON.stringify(played.shown.at(-1)?.frame)).toContain(
      'Pressed ' + i
    );
    played.run(20);
  }
  expect(changes(played, (nodes) => items(nodes)[2]?.fill)).toBeLessThanOrEqual(
    7
  );
  played.session.dispose();
});

test('leaving a field sends nothing again while a frame waits', () => {
  const played = play(
    ([n], edits) =>
      pages(
        {
          tag: 'input',
          depth: 1,
          type: 'text',
          label: 'Word',
          change: true,
          text: edits ? 'x' : '',
        },
        ...routes['the color of a card'](odd(n))
      ),
    [50]
  );
  played.run(100);
  const edit = { item: 2, label: 'Word', text: 'x', n: 1 };
  played.session.input(0, { ...edit, from: '' });
  // At some of these times a frame waits, and at others none does.
  for (let i = 0; i < 200; i++) {
    played.run(7);
    played.session.input(0, { ...edit, from: 'x', final: true });
  }
  played.run(100);
  expect(items(played.shown.at(-1)?.frame.nodes ?? [])[2]).toMatchObject({
    text: 'x',
    heard: 1,
  });
  expect(played.edits()).toBe(1);
  played.session.dispose();
});

test('what a person changes themselves shows at once, however fast', () => {
  const played = play(
    (_, presses) => pages(...routes['the color of a card'](odd(presses))),
    [1000]
  );
  played.run(20);
  const before = played.shown.length;
  for (let i = 1; i <= 20; i++) {
    played.press();
    played.run(30);
    expect(played.shown.length).toBe(before + i);
  }
  played.session.dispose();
});

/** A person who drags sends what they did sixty times a second. */
function drag(draw: Draw, ms: number) {
  const played = play(draw, [ms]);
  played.run(20);
  for (let i = 0; i < 300; i++) {
    played.press();
    played.run(i % 3 ? 17 : 16);
  }
  played.run(200);
  expect(played.failed).not.toHaveBeenCalled();
  expect(played.shown.at(-1)?.frame.nodes).toEqual(played.now());
  played.session.dispose();
  return played;
}
/** To and fro between 0 and 1, `strokes` times a second. */
const stroke = (moves: number, strokes: number) =>
  0.5 - 0.5 * Math.cos((moves / 60) * strokes * 2 * Math.PI);
test.each([1, 2, 3])(
  'a counter keeps its pace beside %i fast strokes a second',
  (strokes) => {
    const { steps } = drag(
      ([n], moves) =>
        pages(
          ...board({
            x: 210 * stroke(moves, strokes),
            y: 5,
            width: 90,
            height: 90,
            fill: 'ink',
          }),
          words('Count ' + n, 1)
        ),
      100
    );
    expect(steps[0]).toBeGreaterThanOrEqual(48);
  }
);
test.each([1.5, 2, 3])(
  'a ball flies on beside a paddle at %d strokes a second',
  (strokes) => {
    const { steps } = drag(
      ([n], moves) =>
        pages(
          ...board(
            {
              x: 240 * stroke(moves, strokes),
              y: 88,
              width: 60,
              height: 10,
              fill: 'ink',
            },
            {
              tag: 'circle',
              cx: 15 * Math.abs((n % 40) - 20),
              cy: 45,
              r: 6,
              fill: 'signal',
            }
          )
        ),
      50
    );
    expect(steps[0]).toBeGreaterThanOrEqual(90);
  }
);
test('a person who drags lets no clock flash', () => {
  const played = drag(
    ([n], moves) =>
      pages(
        ...routes['the color of a card'](odd(n)),
        ...board({
          x: 210 * stroke(moves, 2),
          y: 5,
          width: 90,
          height: 90,
          fill: 'ink',
        })
      ),
    50
  );
  expect(changes(played, (nodes) => items(nodes)[2]?.fill)).toBeLessThanOrEqual(
    7
  );
});

const breath = (n: number) => 30 + 20 * Math.sin((n / 40) * 2 * Math.PI);
const grey = (n: number) => {
  const part = Math.round(127 + 127 * Math.sin((n / 40) * 2 * Math.PI));
  return ('#' + part.toString(16).padStart(2, '0').repeat(3)) as `#${string}`;
};
const quiet: Record<string, [ms: number, draw: (n: number) => ViewItem[]]> = {
  'a histogram with new observations in the same bins': [
    50,
    (n) => [
      {
        tag: 'distribution', depth: 1, label: 'Numbers', kind: 'histogram',
        binStart: 0, binWidth: 5, samples: odd(n) ? [0, 1, 2, 6] : [7, 4, 2, 1],
      },
    ],
  ],
  'a box plot with reordered observations': [
    50,
    (n) => [
      {
        tag: 'distribution', depth: 1, label: 'Numbers', kind: 'box',
        samples: odd(n) ? [1, 2, 3, 4, 5] : [5, 2, 4, 3, 1],
      },
    ],
  ],
  'number line intervals at the same positions on a rescaled axis': [
    50,
    (n) => Array.from({ length: 6 }, (_, i): ViewItem => ({
      tag: 'numberline', depth: 1, label: 'Range ' + i, min: 0, max: odd(n) ? 10 : 100,
      interval: odd(n) ? [1, 9, '[]'] : [10, 90, '[]'],
    })),
  ],
  'a ball that bounces': [
    50,
    (n) => {
      const t = (n % 40) / 20;
      return board({
        tag: 'circle',
        cx: 150,
        cy: 90 - 75 * t * (2 - t),
        r: 12,
        fill: 'signal',
      });
    },
  ],
  'a ball that crosses in a second': [
    50,
    (n) =>
      board({
        tag: 'circle',
        cx: 15 * Math.abs((n % 40) - 20),
        cy: 50,
        r: 10,
        fill: 'ink',
      }),
  ],
  ...Object.fromEntries(
    [1.5, 2, 3].map((swings) => [
      'a small ball that swings ' + swings + ' times a second',
      [
        50,
        (n: number) =>
          board({
            tag: 'circle',
            cx: 150 + 140 * Math.sin((n / 20) * swings * 2 * Math.PI),
            cy: 50,
            r: 10,
            fill: 'ink',
          }),
      ],
    ])
  ),
  'a fan with narrow blades': [
    50,
    (n) =>
      board(
        ...[0, 120, 240].map((at) => {
          const from = (at + n * 27) % 360;
          return {
            tag: 'sector' as const,
            cx: 150,
            cy: 50,
            r: 48,
            from,
            to: from + 14,
            fill: 'ink' as const,
          };
        })
      ),
  ],
  'numbers in a sentence': [
    50,
    (n) => [
      words(
        ('It is ' + (n / 20).toFixed(2) + ' seconds since the start. ').repeat(
          20
        ),
        1
      ),
    ],
  ],
  'a table of live numbers': [
    50,
    (n) => [
      {
        tag: 'table',
        depth: 1,
        label: 'Live',
        head: ['Name', 'A', 'B', 'C', 'D'],
        rows: Array.from({ length: 30 }, (_, r) => [
          'Row ' + (r + 10),
          ...[1, 2, 3, 4].map((c) =>
            String(100000 + ((n * 7919 * (r + 3) * c) % 899999))
          ),
        ]),
      },
    ],
  ],
  'a circle that breathes': [
    50,
    (n) =>
      board({ tag: 'circle', cx: 150, cy: 50, r: breath(n), fill: 'signal' }),
  ],
  'a card that fades slowly': [
    50,
    (n) => [card({ fill: grey(n) }), words('In')],
  ],
  'a countdown': [
    50,
    (n) => [
      card({ fill: 'ink' }),
      words((60 - n / 20).toFixed(2)),
      ...board({
        tag: 'sector',
        cx: 150,
        cy: 50,
        r: 45,
        inner: 30,
        from: 0,
        to: 360 - (n % 360),
        fill: 'signal',
      }),
    ],
  ],
  'a metronome at 180': [
    333,
    (n) => [
      card({ fill: odd(n) ? 'signal' : 'tint' }),
      words(odd(n) ? 'Tick' : 'Tock'),
    ],
  ],
  'a step on a row of pads': [
    125,
    (n) => [
      { tag: 'grid', depth: 1, columns: 8 },
      ...Array.from({ length: 8 }, (_, i): ViewItem[] => [
        { tag: 'box', depth: 2, fill: i === n % 8 ? 'signal' : 'tint' },
        words(String(i), 3),
      ]).flat(),
    ],
  ],
  'a small light': [
    50,
    (n) =>
      board({
        tag: 'circle',
        cx: 150,
        cy: 50,
        r: 15,
        fill: odd(n) ? 'signal' : 'tint',
      }),
  ],
  'two pale colors': [
    50,
    (n) => [card({ fill: odd(n) ? '#ffffff' : '#f2f2f2' }), words('Now')],
  ],
  'two colors that are nearly one': [
    50,
    (n) => [card({ fill: odd(n) ? '#606060' : '#686868' }), words('Now')],
  ],
  'a pill that says something else': [
    50,
    (n) => [
      { tag: 'row', depth: 1 },
      words('Now'),
      { tag: 'badge', depth: 2, tone: odd(n) ? 'bad' : 'good', text: odd(n) ? 'IFR' : 'VFR' },
    ],
  ],
  'a choice that goes round': [
    50,
    (n) => [
      { tag: 'choice', depth: 1, label: 'Step', options: ['One', 'Two', 'Three'], value: n % 3, change: true },
    ],
  ],
};
test.each(Object.keys(quiet))('%s keeps its pace', (name) => {
  const [ms, draw] = quiet[name];
  const played = play(([n]) => pages(...draw(n)), [ms]);
  played.run(4000);
  // The first one, and one for each step.
  expect(played.shown.length).toBe(1 + played.steps[0]);
  expect(played.steps[0]).toBeGreaterThanOrEqual(Math.floor(4000 / ms) - 1);
  played.session.dispose();
});

test.each([
  ['bounce', bounce],
  ['another bounce', bounceToo],
  ['rhythm', rhythm],
  ['stopwatch', stopwatch],
])('the saved answer %s keeps its pace', async (_, source) => {
  const guest = (await createRuntime()).open();
  try {
    let nodes: AnswerUiNode[] = [];
    const programs = compileAnswerUi(source);
    for (const program of programs) {
      const reply = guest.install(program) as {
        node?: AnswerUiNode;
        nodes?: AnswerUiNode[];
      };
      nodes = reply.nodes ?? [...nodes, reply.node as AnswerUiNode];
    }
    let frame = validateFrame({ revision: programs.length, nodes });
    const update = (reply: object) =>
      (frame =
        'indices' in reply
          ? mergeUpdate(frame, reply as Update)
          : validateFrame(reply));
    for (const [n, node] of frame.nodes.entries()) {
      const at =
        node.type === 'button'
          ? [1]
          : node.type === 'view'
          ? node.items.flatMap((p, i) => (p.press ? [i + 1] : []))
          : [];
      for (const code of at)
        if (!guest.clocks().length)
          update(guest.input(programs.length, n, code));
    }
    const [clock] = guest.clocks();
    expect(clock).toBeDefined();
    const guard = createFlashGuard();
    guard.show(frame, true);
    for (let step = 0; step < 200; step++) {
      vi.advanceTimersByTime(clock.ms);
      update(guest.tick(programs.length, clock.id));
      expect(guard.wait(frame)).toBe(0);
      expect(guard.show(frame, true)).toBe(0);
    }
  } finally {
    guest.dispose();
  }
});
