import { expect, test } from 'vitest';
import retreat from '../demo/retreat.txt?raw';
import { axisTicks, scale } from './view/chart';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import { validateFrame, type Program } from './protocol';

function compile(source: string) {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), 'live');
  for (const char of source) compiler.push(char);
  compiler.finish();
  return programs;
}

test('mixed edits during single-character streaming reach both charts and the final total', async () => {
  const programs = compile(retreat);
  const session = (await createRuntime()).open();
  try {
    expect(programs).toHaveLength(7);
    session.install(programs[0]);
    session.input(1, 0, 12);
    session.install(programs[1]);
    for (const value of [-1, 1.5, 3])
      expect(() => session.input(2, 1, value)).toThrow();
    session.input(2, 1, 1);
    session.install(programs[2]);
    expect(() => session.input(3, 2, 2)).toThrow();
    session.input(3, 2, 0);
    expect(session.install(programs[3]).nodes[3]).toMatchObject({
      value: '$3528',
    });
    expect(() => session.input(4, 3, 0)).toThrow();
    expect(session.install(programs[4]).nodes[4]).toMatchObject({
      points: [
        ['Rooms', 3240],
        ['Transport', 288],
        ['Lunch', 0],
      ],
    });
    expect(session.install(programs[5]).nodes[5]).toMatchObject({
      points: [
        ['1 day', 1368],
        ['2 days', 2448],
        ['3 days', 3528],
        ['4 days', 4608],
        ['5 days', 5688],
      ],
    });
    session.install(programs[6]);
    // Exercise all 126 combinations in the same guest, including both endpoints.
    for (let n = 4; n <= 24; n++) {
      session.input(7, 0, n);
      for (const [i, fare] of [40, 24, 12].entries()) {
        session.input(7, 1, i);
        for (const meals of [0, 1]) {
          const { nodes } = session.input(7, 2, meals);
          const total = n * (fare + 3 * (90 + 16 * meals));
          expect(nodes[3]).toMatchObject({ value: '$' + total });
          expect(nodes[4]).toMatchObject({
            points: [
              ['Rooms', 270 * n],
              ['Transport', fare * n],
              ['Lunch', 48 * n * meals],
            ],
          });
          expect(nodes[5]).toMatchObject({
            points: [1, 2, 3, 4, 5].map((days) => [
              days === 1 ? '1 day' : days + ' days',
              n * (fare + days * (90 + 16 * meals)),
            ]),
          });
        }
      }
    }
  } finally {
    session.dispose();
  }
});

test('chart scaling keeps zero in range with signed, constant and empty-cost series', () => {
  const signed = scale([
    ['A', [-2, 1]],
    ['B', [6, 0]],
  ]);
  expect([-2, 0, 6].map(signed.percent)).toEqual([0, 25, 100]);
  expect(scale([['', [0, 0]]]).percent(0)).toBe(0);
  expect(scale([['', [-1, -1]]]).percent(0)).toBe(100);
  expect(scale([['', [4, 4]]]).percent(4)).toBe(100);
});
test.each([
  { type: 'select', label: 'x', options: ['A', 'A'], value: 0 },
  { type: 'select', label: 'x', options: ['A', 'B'], value: 2 },
  { type: 'toggle', label: 'x', value: true },
  { type: 'metric', label: 'x', value: 23 },
  ...[
    [],
    [['A', 1]],
    [
      ['A', '5'],
      ['B', 2],
    ],
    [
      ['A', Infinity],
      ['B', 2],
    ],
    Array(25).fill(['A', 1]),
  ].map((points) => ({
    type: 'chart',
    kind: 'line',
    title: 'x',
    unit: 'm',
    points,
  })),
  {
    type: 'chart',
    kind: 'bar',
    title: 'x',
    unit: 'm',
    points: [
      ['A', 1],
      ['B', 2],
    ],
    html: 'bad',
  },
])('rejects an invalid $type frame', (node) => {
  expect(() => validateFrame({ revision: 1, nodes: [node] })).toThrow();
});
test('live select and toggle handlers must be paired with their own slots', () => {
  expect(() =>
    compile(retreat.replace('onChange={setTravel}', 'onChange={setMeals}'))
  ).toThrow();
  expect(() =>
    compile(retreat.replace('onChange={setMeals}', 'onChange={setTravel}'))
  ).toThrow();
});
test.each([
  [0, 151, [200, 150, 100, 50, 0]],
  [-3, 16.5, [20, 15, 10, 5, 0, -5]],
  [-10, 0, [0, -2.5, -5, -7.5, -10]],
  [0, 0.03, [0.03, 0.02, 0.01, 0]],
  [0, 1, [1, 0.75, 0.5, 0.25, 0]],
  [-1e15, 1e15, [1e15, 5e14, 0, -5e14, -1e15]],
  // There is no number between these to be a step.
  [-1e-323, 1e-323, [1, 0, -1]],
  [0, 5e-324, [1, 0]],
  [-1.7e308, 1.7e308, [1, 0, -1]],
])('an axis from %d to %d has round, even steps', (low, high, expected) => {
  const ticks = axisTicks(low, high);
  ticks.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 9));
  expect(ticks).toHaveLength(expected.length);
  expect(ticks.some((v) => Object.is(v, -0))).toBe(false);
});
