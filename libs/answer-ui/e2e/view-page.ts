// The page of e2e/view.ts. It mounts the package's own renderer, style sheet
// and chat registrations from source, in React and in Angular. Only the
// guest is replaced, as in the unit tests: layout, pointer capture, the SVG
// matrix and the cascade are the browser's.
import '@angular/compiler';
import { NgComponentOutlet } from '@angular/common';
import {
  Component,
  createComponent,
  provideZonelessChangeDetection,
  signal,
  type Type,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type {
  AnswerUiError,
  AnswerUiHandleOptions,
  Frame,
  InputValue,
  Program,
  ViewItem,
} from '../src/api';
import type { AnswerUiBindingOptions } from '../src/binding';
import { connect } from '../src/client';
import { readCode } from '../src/view/codes';
import {
  AnswerUiViewComponent,
  AnswerUiBlockComponent,
  answerUi as angularAnswerUi,
} from '../src/angular';
import {
  AnswerUiView,
  AnswerUiBlock,
  answerUi,
  type AnswerUiPart,
} from '../src/react';

const items: ViewItem[] = [
  { tag: 'stack', depth: 0 },
  {
    tag: 'svg',
    depth: 1,
    width: 200,
    height: 100,
    label: 'Board',
    pointer: true,
  },
  {
    tag: 'circle',
    depth: 2,
    cx: 20,
    cy: 30,
    r: 8,
    fill: 'signal',
    label: 'Handle',
    pointer: true,
    keyboard: true,
  },
];
const board: Frame = { revision: 1, nodes: [{ type: 'view', items }] };
/** A ball, a dial and parts of a whole, before and after a change. */
const scene = (n: number): Frame => ({
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'stack', depth: 0 },
        { tag: 'svg', depth: 1, width: 200, height: 100, label: 'Scene' },
        { tag: 'circle', depth: 2, cx: n, cy: 50, r: 8, fill: 'ink' },
        { tag: 'sector', depth: 2, cx: 100, cy: 50, r: 30, from: 0, to: n, fill: 'signal' },
        {
          tag: 'chart',
          depth: 1,
          kind: 'bar',
          label: 'Day',
          unit: 'h',
          labels: ['Work', 'Rest'],
          series: [['', [n / 10, 24 - n / 10]]],
          change: true,
          total: 24,
          min: 0,
          max: 24,
          step: 0.5,
        },
      ],
    },
  ],
});
/** A line to change, and a dial in every color. */
const lines: Frame = {
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'stack', depth: 0 },
        {
          tag: 'chart',
          depth: 1,
          kind: 'line',
          label: 'Week',
          unit: 'h',
          labels: ['Mon', 'Tue', 'Wed'],
          series: [['', [3, 5, 9]]],
          change: true,
          min: 0,
          max: 10,
          step: 1,
        },
        { tag: 'svg', depth: 1, width: 200, height: 100, label: 'Dial' },
        ...(['ink', 'paper', 'signal', 'muted', 'tint'] as const).map(
          (fill, i): ViewItem => ({
            tag: 'sector',
            depth: 2,
            cx: 100,
            cy: 50,
            r: 40,
            from: i * 72,
            to: i * 72 + 72,
            fill,
          })
        ),
      ],
    },
  ],
};
const words = (text: string, depth: number): ViewItem => ({ tag: 'text', depth, text });
const tile = (text: string, more: Partial<ViewItem> = {}): ViewItem[] => [
  { tag: 'box', depth: 2, press: true, ...more },
  words(text, 3),
];
const plain = (text: string, more: Partial<ViewItem> = {}): ViewItem => ({
  tag: 'button',
  depth: 2,
  text,
  press: true,
  ...more,
});
const range = (label: string, disabled: boolean): ViewItem => ({
  tag: 'input',
  depth: 1,
  type: 'range',
  label,
  min: 0,
  max: 10,
  value: 5,
  change: true,
  disabled,
});
const cities = ['Amsterdam', 'Singapore', 'Barcelona', 'Melbourne', 'Vancouver', 'Bucharest'];
/** What has to look right on a phone, inside the text of a chat, and switched off. */
const look: Frame = {
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'stack', depth: 0 },
        { tag: 'row', depth: 1 },
        ...cities.slice(0, 3).flatMap((name, i) => tile(name, { pressed: !i })),
        { tag: 'row', depth: 1 },
        { tag: 'box', depth: 2 },
        { tag: 'metric', depth: 3, label: 'Total', text: '$1,234.50' },
        { tag: 'box', depth: 2 },
        { tag: 'metric', depth: 3, label: 'Rest', text: '$999' },
        {
          tag: 'table',
          depth: 1,
          label: 'Hours',
          head: ['', ...cities.slice(0, 3)],
          rows: [['Week 1', '09:00', '14:00', '20:00 previous day']],
        },
        {
          tag: 'table',
          depth: 1,
          label: 'Everywhere',
          head: ['', ...cities],
          rows: [['Week 1', ...cities.map(() => '14:00')]],
        },
        { tag: 'table', depth: 1, label: 'Long', head: ['Key', 'Cost'], rows: [['k'.repeat(200), '$3']] },
        { tag: 'row', depth: 1 },
        ...tile('t'.repeat(200)),
        ...tile('Ink', { fill: 'ink' }),
        { tag: 'row', depth: 1 },
        ...['0', '90', '180'].map((name) => plain(name)),
        { tag: 'row', depth: 1 },
        ...['Move up', 'Move down', 'Send to back', 'Bring to front'].map((name) => plain(name)),
        { tag: 'row', depth: 1 },
        plain('Start'),
        plain('Reset'),
        { tag: 'row', depth: 1 },
        plain('Chosen', { pressed: true }),
        plain('Other', { pressed: false }),
        { tag: 'row', depth: 1 },
        plain('Mon', { pressed: true }),
        plain('Tue', { pressed: false }),
        plain('Clear'),
        {
          tag: 'table',
          depth: 1,
          label: 'Plan',
          head: ['Day', 'What to do', 'Cost'],
          rows: [
            ['Monday', 'Take the early train to the coast and have lunch at the market', '$40'],
            ['Tuesday', 'Museum in the morning, then a slow boat trip around the islands', '$65'],
          ],
        },
        { tag: 'row', depth: 1 },
        { tag: 'box', depth: 2 },
        {
          tag: 'table',
          depth: 3,
          label: 'In a card',
          head: ['', ...cities.slice(0, 3)],
          rows: [['Week 1', '09:00', '14:00', '20:00']],
        },
        { tag: 'box', depth: 2 },
        { tag: 'metric', depth: 3, label: 'Days', text: '12' },
        { tag: 'row', depth: 1 },
        plain('Off', { disabled: true }),
        plain('Chosen before', { disabled: true, pressed: true }),
        range('Moves', false),
        range('Stands', true),
        { tag: 'row', depth: 1 },
        ...['Discount', 'Voucher'].map((name) => ({ ...range(name, false), depth: 2 })),
        { tag: 'row', depth: 1 },
        { ...range('Persons', false), type: 'number', depth: 2 },
        plain('Add'),
        words('Total $42', 2),
        ...tile('Large'),
        { tag: 'row', depth: 1 },
        ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
          (label): ViewItem => ({
            tag: 'input',
            depth: 2,
            type: 'checkbox',
            label,
            checked: true,
            change: true,
          })
        ),
        {
          tag: 'chart',
          depth: 1,
          kind: 'line',
          label: 'Chance',
          unit: '%',
          labels: ['one', 'two', 'three'],
          series: [
            ['Low', [10, 20, 30]],
            ['High', [40, 60, 99]],
          ],
          mark: 1,
          scrub: true,
        },
      ],
    },
    { type: 'view', items: [{ tag: 'stack', depth: 0 }] },
    {
      type: 'view',
      items: [{ tag: 'tokens', depth: 0, parts: [['x'.repeat(80), 'Long identifier']] }],
    },
    {
      type: 'view',
      items: [
        { tag: 'grid', depth: 0, columns: 3 },
        ...[2, 4, 2].flatMap((count): ViewItem[] => [
          { tag: 'box', depth: 1 },
          { tag: 'row', depth: 2 },
          ...Array.from({ length: count }, (_, i): ViewItem => ({
            tag: 'metric', depth: 3, label: 'Day ' + (i + 1), text: '12',
          })),
        ]),
      ],
    },
  ],
};
/** Things with no box around them, as a fragment in an answer gives them. */
const loose: Frame = {
  revision: 1,
  nodes: [
    { type: 'view', items: [plain('One', { depth: 0 }), plain('Two', { depth: 0 })] },
    {
      type: 'view',
      items: [
        words('Hours', 0),
        {
          tag: 'table',
          depth: 0,
          label: 'Loose',
          head: ['', ...cities],
          rows: [['Week 1', ...cities.map(() => '14:00')]],
        },
      ],
    },
  ],
};
/** Names on shapes to press or to follow, and one beside them. */
const pressing: Frame = {
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'svg', depth: 0, width: 400, height: 100, label: 'Rooms' },
        { tag: 'circle', depth: 1, cx: 50, cy: 50, r: 30, fill: 'tint', label: 'Kitchen', press: true },
        { tag: 'text', depth: 1, x: 50, y: 54, text: 'Kitchen' },
        { tag: 'rect', depth: 1, x: 120, y: 20, width: 80, height: 60, fill: 'tint', label: 'Pad', pointer: true },
        { tag: 'text', depth: 1, x: 160, y: 54, text: 'Pad' },
        { tag: 'text', depth: 1, x: 320, y: 54, text: 'Elsewhere' },
      ],
    },
  ],
};
const pressed: Record<string, number[]> = { react: [], angular: [] };
/** Ranges alone and in rows, with short and long names, that all show one value. The words in the boxes beside them grow with it. */
const ranges = (display: string): Frame => {
  const one = (label: string, depth: number): ViewItem => ({ ...range(label, false), depth, display });
  const long = 'Average distance you cover each week';
  const beside = (depth: number): ViewItem[] => [
    { tag: 'box', depth },
    words('This takes a good while. '.repeat(display.length), depth + 1),
  ];
  return {
    revision: 1,
    nodes: [
      { type: 'slider', label: 'Count', value: Number(display.length), min: 0, max: 100 },
      {
        type: 'view',
        items: [
          { tag: 'stack', depth: 0 },
          one('Sleep', 1),
          one(long, 1),
          { tag: 'row', depth: 1 },
          one('Sleep', 2),
          one('Work', 2),
          { tag: 'row', depth: 1 },
          one('Rest', 2),
          one(long, 2),
          one('Temperature', 2),
          { tag: 'row', depth: 1 },
          { tag: 'box', depth: 2 },
          one('Pace', 3),
          ...beside(2),
          { tag: 'row', depth: 1 },
          one('Pace', 2),
          ...beside(2),
          { tag: 'grid', depth: 1, columns: 2 },
          one('Pace', 2),
          ...beside(2),
          // Numbers of different widths, two for each name.
          {
            tag: 'chart',
            depth: 1,
            kind: 'bar',
            label: 'Steps',
            labels: ['Mon', 'Tue', 'Wed'],
            series: [
              ['Plan', [1000, 999, 7]],
              ['Real', [-12345, 970, 80]],
            ],
          },
        ],
      },
    ],
  };
};
const say: Record<string, (display: string) => void> = {};
Object.assign(window, { pressed, say });
const show: Record<string, (n: number) => void> = {};
Object.assign(window, { show });
/** A ball to pick up, with its name, and one a clock moves. */
const track = (x: number, tick: number): Frame => ({
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'svg', depth: 0, width: 400, height: 100, label: 'Track' },
        { tag: 'circle', depth: 1, cx: tick, cy: 15, r: 5, fill: 'ink' },
        {
          tag: 'circle',
          depth: 1,
          cx: x,
          cy: 50,
          r: 45,
          fill: 'signal',
          label: 'Ball',
          drag: true,
          dragX: [50, 350],
        },
        { tag: 'text', depth: 1, x, y: 55, text: 'Ball' },
      ],
    },
  ],
});
/**
 * An answer that puts the ball where it is told, a moment later. As from the
 * worker, no frame comes between an edit and its answer. Commit each track
 * frame before draw returns. Otherwise a framework can batch a clock tick
 * marked as independent with the preceding pointer reply.
 */
const tracks: Record<string, ReturnType<typeof createTrack>> = {};
Object.assign(window, { tracks });
function createTrack(draw: (frame: Frame) => void) {
  const now = { x: 50, tick: 5 };
  const show = () => draw(track(now.x, now.tick));
  let timer = 0;
  let waiting = 0;
  let answered = false;
  return {
    now,
    /** When the clock first moved in a frame of its own after an answer. */
    alone: Infinity,
    clock(on: boolean) {
      clearInterval(timer);
      if (!on) return;
      this.alone = Infinity;
      answered = false;
      timer = window.setInterval(() => {
        now.tick = 5 + ((now.tick + 5) % 390);
        if (waiting) return;
        if (answered) this.alone = Math.min(this.alone, performance.now());
        show();
      }, 100);
    },
    go(x: number) {
      now.x = x;
      show();
    },
    input(_: number, code: InputValue) {
      waiting++;
      setTimeout(() => {
        now.x = readCode(code).point?.[0] ?? now.x;
        if (--waiting) return;
        answered = true;
        show();
      }, 3);
    },
  };
}
const card = (text: string, fill?: ViewItem['fill']): ViewItem[] => [
  { tag: 'box', depth: 2, ...(fill && { fill }) },
  words(text, 3),
  { ...words('42', 3), size: 'large' },
];
/** What a clock turns from dark to light. All of it is large on this page. */
const blinks: Record<string, (fill: '#000000' | '#ffffff') => ViewItem[]> = {
  card: (fill) => [
    { tag: 'box', depth: 1, fill },
    words('Lamp', 2),
    words('20 a second', 2),
  ],
  // It takes a line of its own below the cards.
  drawing: (fill) => [
    { tag: 'row', depth: 1 },
    ...card('Oven'),
    ...card('Tray'),
    { tag: 'svg', depth: 2, width: 300, height: 100, label: 'Lamp' },
    { tag: 'circle', depth: 3, cx: 150, cy: 50, r: 48, fill },
  ],
  // The last one has a line for itself, and there it is wide.
  last: (fill) => [
    { tag: 'row', depth: 1 },
    ...[...'ABCDEFG'].flatMap((name) => card(name)),
    ...card('H', fill),
  ],
};
/**
 * What a clock would turn from dark to light and back 20 times a second, once
 * the button is pressed. The client is the real one.
 */
function createBlink(name: string, draw: (frame: Frame) => void) {
  let step = 0;
  let presses = 0;
  const nodes = (): Frame['nodes'] => [
    {
      type: 'view',
      items: [
        { tag: 'stack', depth: 0 },
        { tag: 'row', depth: 1 },
        plain('Go'),
        words('Pressed ' + presses, 2),
        ...blinks[name](step % 2 ? '#000000' : '#ffffff'),
      ],
    },
  ];
  const worker = {
    postMessage({ type }: { type: string }) {
      setTimeout(() => {
        if (type === 'tick') step++;
        if (type === 'input') presses++;
        const reply =
          type === 'install'
            ? { revision: 1, nodes: nodes() }
            : { revision: 1, indices: [0], nodes: nodes() };
        const clocks = presses ? [{ id: 1, ms: 50, place: '0.0' }] : [];
        worker.onmessage?.call(
          worker,
          new MessageEvent('message', { data: { reply, clocks } })
        );
      });
    },
    terminate: () => undefined,
  } as unknown as Worker;
  const session = connect(
    () => worker,
    draw,
    ({ code }) => console.error(code)
  );
  return {
    start: () => session.install({ ...programs[0], hooks: true }),
    input: (index: number, value: InputValue) => session.input(index, value),
  };
}
const slider = (label: string): Frame => ({
  revision: 1,
  nodes: [{ type: 'slider', label, value: 30, min: 1, max: 100 }],
});
const programs: Program[] = [
  { kind: 'init', selective: true, revision: 1, source: 'fixture' },
];
const body =
  'function Answer() {\n  const [n, setN] = useState(2)\n  return (\n    <stack>\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\n      <text>{n * 3 + " pieces"}</text>\n    </stack>\n  )\n}';
const part: AnswerUiPart = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  position: 1,
  epoch: 0,
  source: body,
  phase: 'complete',
};
const labels = {
  incomplete: 'Unfinished',
  unavailable: 'Broken',
  retry: 'Again',
};

type Outcome = 'frame' | 'none' | 'fail' | 'fail-first' | 'undo' | 'words' | 'arrive';
/** A field that shows what it was given in small letters. Enter empties it. */
const field = (text: string, heard?: number): Frame => ({
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        {
          tag: 'input',
          depth: 0,
          type: 'text',
          label: 'Herb',
          text,
          change: true,
          enter: true,
          ...(heard && { heard }),
        },
      ],
    },
  ],
});
function runtime(outcome: Outcome, label = 'Copies'): AnswerUiBindingOptions {
  let opened = 0;
  return {
    loadRuntime: async () => ({
      readAnswerUiStream: () => Promise.reject(Error('Not used')),
      createAnswerUi({ onFrame, onError, onInputRejected }: AnswerUiHandleOptions) {
        const fails = outcome === 'fail' || (outcome === 'fail-first' && !opened++);
        return {
          input(index: number, value: InputValue) {
            if (typeof value === 'object')
              setTimeout(() =>
                onFrame(field((value.text ?? '').toLowerCase(), value.n))
              );
            if (outcome !== 'undo') return;
            onFrame({ ...slider(label), revision: programs.length });
            onInputRejected?.({
              code: 'constraint',
              index,
              revision: programs.length,
            });
          },
          dispose: () => undefined,
          install(program: Program) {
            if (outcome === 'none') return;
            // A first control lower than the placeholder, then the rest.
            if (outcome === 'arrive')
              return onFrame({
                revision: program.revision,
                nodes: [
                  { type: 'toggle', label, value: 0 } as const,
                  { type: 'text', value: 'Six pieces' } as const,
                ].slice(0, program.revision),
              });
            onFrame(
              outcome === 'words'
                ? field('')
                : { ...slider(label), revision: program.revision }
            );
            if (fails)
              queueMicrotask(() =>
                onError({ code: 'guest-failed', revision: 1 } as AnswerUiError)
              );
          },
          whenFrame: () =>
            outcome === 'none'
              ? new Promise<never>(() => undefined)
              : Promise.resolve(),
        };
      },
    }),
  } as unknown as AnswerUiBindingOptions;
}

const sent: Record<string, [number, InputValue][]> = { react: [], angular: [] };
Object.assign(window, { sent });
function place(name: string, style = '') {
  const host = document.createElement('div');
  host.dataset['case'] = name;
  host.setAttribute('style', 'width: 400px; margin: 8px;' + style);
  document.body.append(host);
  return host;
}
const tinted = '--tp-answer-ui-tint: rgb(1, 2, 3);';

const dark =
  'width: 328px; color-scheme: dark; background: #1c1d22; color: #ececf1; --tp-chat-text: #ececf1; --tp-chat-surface: rgb(28, 29, 34); --tp-chat-surface-alt: #2a2c33; --tp-chat-muted: #9a9ca6;';
// A block that compiles and then stops, so it offers Retry, and the one that
// corrects it. The runtime of these cases fails the first block it is given.
const stopped: AnswerUiPart = { ...part, source: body.replace('n * 3', 'n * 4') };
const corrected: AnswerUiPart = { ...part, key: '0:1', epoch: 1 };
const correct: Record<string, () => void> = {};
Object.assign(window, { correct });

// One block as chat hands it over while it arrives.
const arriving: AnswerUiPart[] = [
  { ...part, source: body.slice(0, body.indexOf('      <input')), phase: 'streaming' },
  { ...part, source: body.slice(0, body.indexOf('      <text')), phase: 'streaming' },
  { ...part, phase: 'closed' },
  part,
];
const arrive: Record<string, (step: number) => void> = {};
Object.assign(window, { arrive });

// The same local inputs at a phone width in both adapters.
const unicode: ViewItem = { tag: 'unicode', depth: 1, original: 'é', limit: 5 };
const motion: ViewItem = {
  tag: 'motion',
  depth: 1,
  mode: 'velocity',
  points: [[0, 2], [10, -2]],
};
const investigations: Frame = {
  revision: 1,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'stack', depth: 0 },
        {
          tag: 'lineage',
          depth: 1,
          records: [
            ['A', 12],
            ['B', 8],
          ],
          matches: [
            ['A', 'red'],
            ['A', 'blue'],
            ['B', 'red'],
          ],
        },
        {
          tag: 'traces',
          depth: 1,
          before: [['run', 1, 'count', 3]],
          after: [
            ['run', 1, 'count', 0],
            ['run', 2, 'count', 3],
          ],
        },
        {
          tag: 'edits',
          depth: 1,
          source: 'draft@2',
          changes: [['Fri', 'Mon']],
        },
        {
          tag: 'regions',
          depth: 1,
          before: 'unavailable@1',
          boxes: [['Save', 25, 25, 50, 50]],
        },
        {
          tag: 'equation',
          depth: 1,
          original: '2(x+3)=10',
          attempt: '2x+3=10',
        },
        { tag: 'slice', depth: 1, offset: 1.5 },
        { tag: 'counterexample', depth: 1, limit: 2, length: 3 },
        {
          tag: 'balance',
          depth: 1,
          total: 90,
          unit: 'min',
          terms: [
            ['Talks', 6, 12],
            ['Breaks', 5, 3],
            ['Questions', 1, 3],
          ],
        },
        unicode,
        motion,
        { ...unicode, disabled: true },
        { ...motion, disabled: true },
      ],
    },
  ],
};
const localProps = {
  frame: investigations,
  components: {
    sources: new Map([
      ['draft@2', { kind: 'text' as const, text: 'Ship Fri.' }],
    ]),
  },
  input: () => {
    throw Error('local data left the view');
  },
};

// React.
const react = (name: string, node: ReactNode, style?: string) =>
  createRoot(place('react-' + name, style)).render(node);
react(
  'drag',
  createElement(AnswerUiView, {
    frame: board,
    input: (index, code) => void sent['react'].push([index, code]),
  })
);
const scenes = createRoot(place('react-scene'));
const showScene = (n: number) =>
  scenes.render(
    createElement(AnswerUiView, { frame: scene(n), input: () => undefined })
  );
showScene(20);
show['react'] = showScene;
react(
  'lines',
  createElement(AnswerUiView, { frame: lines, input: () => undefined })
);
react(
  'look',
  createElement(AnswerUiView, { frame: look, input: () => undefined }),
  'width: 343px'
);
react(
  'loose',
  createElement(AnswerUiView, { frame: loose, input: () => undefined }),
  'width: 343px; display: flex'
);
react(
  'press',
  createElement(AnswerUiView, {
    frame: pressing,
    input: (_, code) => void pressed['react'].push(Number(code)),
  })
);
const rangeRoot = createRoot(place('react-ranges', 'width: 310px; font-family: system-ui, sans-serif'));
say['react'] = (display) =>
  rangeRoot.render(createElement(AnswerUiView, { frame: ranges(display), input: () => undefined }));
say['react']('9 h');
const trackRoot = createRoot(place('react-track'));
const reactTrack = createTrack((frame) =>
  flushSync(() =>
    trackRoot.render(createElement(AnswerUiView, { frame, input: reactTrack.input }))
  )
);
tracks['react'] = reactTrack;
reactTrack.go(50);
for (const name of Object.keys(blinks)) {
  const root = createRoot(place('react-blink-' + name, 'width: 700px;'));
  const blink = createBlink(name, (frame) =>
    root.render(createElement(AnswerUiView, { frame, input: blink.input }))
  );
  blink.start();
}
react(
  'ready',
  createElement(AnswerUiBlock, {
    source: programs,
    options: runtime('frame'),
  })
);
react(
  'pending',
  createElement(AnswerUiBlock, {
    source: programs,
    options: runtime('none'),
  })
);
react(
  'failed',
  createElement(AnswerUiBlock, {
    source: programs,
    options: runtime('fail'),
    labels,
  })
);
react(
  'chat',
  answerUi({
    accepts: () => true,
    options: runtime('frame', 'Count'),
  }).render({
    part,
    message: { id: 'a' },
    labels,
  }),
  tinted
);
const answers = answerUi({
  accepts: () => true,
  options: runtime('fail-first'),
});
const row = (part: AnswerUiPart) =>
  createElement(
    'div',
    { key: part.key },
    answers.render({ part, message: { id: 'a' }, labels })
  );
const corrections = createRoot(place('react-corrected'));
corrections.render(row(stopped));
correct['react'] = () => corrections.render(row(corrected));

react(
  'words',
  createElement(AnswerUiBlock, {
    source: programs,
    options: runtime('words'),
  }),
  dark
);
react(
  'undo',
  answerUi({ accepts: () => true, options: runtime('undo') }).render({
    part,
    message: { id: 'a' },
    labels,
  }),
  dark
);

const arrivals = createRoot(place('react-arriving'));
const arrivalOptions = runtime('arrive');
arrive['react'] = (step) =>
  arrivals.render(
    createElement(AnswerUiBlock, {
      part: arriving[step],
      options: arrivalOptions,
    })
  );
arrive['react'](0);

// Angular.
const app = await createApplication({
  providers: [provideZonelessChangeDetection()],
});
function angular<T>(
  name: string,
  type: Type<T>,
  inputs: Record<string, unknown>,
  style?: string
) {
  const hostElement = document.createElement('div');
  place('angular-' + name, style).append(hostElement);
  const ref = createComponent(type, {
    environmentInjector: app.injector,
    hostElement,
  });
  for (const [key, value] of Object.entries(inputs)) ref.setInput(key, value);
  app.attachView(ref.hostView);
  ref.changeDetectorRef.detectChanges();
  return ref;
}
angular('drag', AnswerUiViewComponent, {
  frame: board,
  input: (index: number, code: number) =>
    void sent['angular'].push([index, code]),
});
const moving = angular('scene', AnswerUiViewComponent, {
  frame: scene(20),
  input: () => undefined,
});
show['angular'] = (n) => moving.setInput('frame', scene(n));
angular('lines', AnswerUiViewComponent, {
  frame: lines,
  input: () => undefined,
});
angular(
  'look',
  AnswerUiViewComponent,
  { frame: look, input: () => undefined },
  'width: 343px'
);
angular(
  'loose',
  AnswerUiViewComponent,
  { frame: loose, input: () => undefined },
  'width: 343px; display: flex'
);
angular('press', AnswerUiViewComponent, {
  frame: pressing,
  input: (_: number, code: number) => void pressed['angular'].push(code),
});
const rangeView = angular(
  'ranges',
  AnswerUiViewComponent,
  { frame: ranges('9 h'), input: () => undefined },
  'width: 310px; font-family: system-ui, sans-serif'
);
say['angular'] = (display) => rangeView.setInput('frame', ranges(display));
const angularTrack = createTrack((frame) => {
  held.setInput('frame', frame);
  held.changeDetectorRef.detectChanges();
});
const held = angular('track', AnswerUiViewComponent, {
  frame: track(50, 5),
  input: angularTrack.input,
});
tracks['angular'] = angularTrack;
for (const name of Object.keys(blinks)) {
  const blink = createBlink(name, (frame) => view.setInput('frame', frame));
  const view = angular(
    'blink-' + name,
    AnswerUiViewComponent,
    { input: blink.input },
    'width: 700px;'
  );
  blink.start();
}
angular('ready', AnswerUiBlockComponent, {
  source: programs,
  options: runtime('frame'),
});
angular(
  'words',
  AnswerUiBlockComponent,
  { source: programs, options: runtime('words') },
  dark
);
angular('pending', AnswerUiBlockComponent, {
  source: programs,
  options: runtime('none'),
});
angular('failed', AnswerUiBlockComponent, {
  source: programs,
  options: runtime('fail'),
  labels,
});
const slot = angularAnswerUi({
  accepts: () => true,
  options: runtime('frame', 'Count'),
});
angular(
  'chat',
  slot.component,
  { part, message: { id: 'a' }, options: slot.options, labels },
  tinted
);
const undo = angularAnswerUi({
  accepts: () => true,
  options: runtime('undo'),
});
angular(
  'undo',
  undo.component,
  { part, message: { id: 'a' }, options: undo.options, labels },
  dark
);
const step = signal(0);
@Component({
  selector: 'app-arriving',
  standalone: true,
  imports: [AnswerUiBlockComponent],
  template: `<tp-answer-ui-block [part]="arriving[step()]" [options]="options" />`,
})
class Arriving {
  readonly step = step;
  readonly arriving = arriving;
  readonly options = arrivalOptions;
}
angular('arriving', Arriving, {});
arrive['angular'] = (next) => step.set(next);
const parts = signal([stopped]);
const chat = angularAnswerUi({
  accepts: () => true,
  options: runtime('fail-first'),
});
@Component({
  selector: 'app-row',
  standalone: true,
  imports: [NgComponentOutlet],
  template: `@for (part of parts(); track part.key) {
    <ng-container
      *ngComponentOutlet="
        chat.component;
        inputs: { part, message, options: chat.options, labels }
      "
    />
    }`,
})
class Row {
  readonly parts = parts;
  readonly chat = chat;
  readonly message = { id: 'a' };
  readonly labels = labels;
}
angular('corrected', Row, {});
correct['angular'] = () => parts.set([corrected]);
react('local', createElement(AnswerUiView, localProps), 'width:320px;');
angular('local', AnswerUiViewComponent, localProps, dark);
Object.assign(window, { mounted: true });
