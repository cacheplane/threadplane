import { beforeAll, expect, test } from 'vitest';
import { createRuntime } from './runtime';
import { testTrajectory } from '../package/test-trajectory';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const answer = (n: number) =>
  [
    '```answer-ui-v1',
    'function Answer() {',
    ' const [boxes, setBoxes] = useState(' + n + ')',
    ' return <stack>',
    '   <input type="range" label="Boxes" min={1} max={12} value={boxes} onChange={setBoxes} />',
    '   <metric label="Mugs" value={boxes * 6} />',
    ' </stack>',
    '}',
    '```',
  ].join('\n');
const first = {
  answer: answer(4),
  checks: [
    { render: 'input' },
    { metric: 'Mugs', text: '24' },
    { control: 'Boxes' },
    { change: 7 },
    { changed: true },
    { metric: 'Mugs', text: '42' },
  ],
};
const next = { answer: answer(7), checks: [{ preserved: true }] };
const run = (...turns: unknown[]) => testTrajectory(turns, engine);

test('runs real edits before checking the next answer', () => {
  expect(run(first, next, { answer: '44', checks: [{ plain: '44' }] })).toEqual(
    { turns: 3, edits: 1 }
  );
  expect(() => run(first, { ...next, answer: answer(4) })).toThrow(
    /turn 2.*preserved/i
  );
  expect(() => run(next)).toThrow(/turn 1.*preserved/i);
  expect(() =>
    run({
      ...first,
      checks: [...first.checks, { change: 8 }, { changed: true }],
    })
  ).not.toThrow();
});

test('checks every edited field on the next turn, before any new edits', () => {
  const twoFields = (boxes: number, spares: number) =>
    answer(boxes)
      .replace(
        ' return <stack>',
        [
          ' const [spares, setSpares] = useState(' + spares + ')',
          ' return <stack>',
          '   <input type="range" label="Spares" min={0} max={5} value={spares} onChange={setSpares} />',
        ].join('\n')
      )
      .replace('boxes * 6', 'boxes * 6 + spares');
  const edit = {
    answer: twoFields(4, 0),
    checks: [
      ...first.checks,
      { control: 'Spares' },
      { change: 2 },
      { changed: true },
      { metric: 'Mugs', text: '44' },
    ],
  };
  expect(run(edit, { ...next, answer: twoFields(7, 2) })).toEqual({
    turns: 2,
    edits: 2,
  });
  for (const answer of [twoFields(4, 2), twoFields(7, 0)]) {
    expect(() => run(edit, { ...next, answer })).toThrow(/turn 2.*preserved/);
  }
});

test('preserves the selected option by text across reordered choices', () => {
  const menu = (initial: string, options: string[]) =>
    [
      '```answer-ui-v1',
      'function Answer() {',
      ' const [v,setV] = useState(' + JSON.stringify(initial) + ')',
      ' return <stack>',
      '   <select label="Finish" options={' +
        JSON.stringify(options) +
        '} value={v} onChange={setV}/>',
      '   <text>{v}</text>',
      ' </stack>',
      '}',
      '```',
    ].join('\n');
  const edit = {
    answer: menu('Matte', ['Matte', 'Gloss']),
    checks: [{ control: 'Finish' }, { change: 'Gloss' }, { changed: true }],
  };
  const options = ['Gloss', 'Matte'];
  expect(run(edit, { ...next, answer: menu('Gloss', options) })).toEqual({
    turns: 2,
    edits: 1,
  });
  expect(() => run(edit, { ...next, answer: menu('Matte', options) })).toThrow(
    /turn 2.*preserved/
  );
  expect(() =>
    run({ ...edit, checks: [{ control: 'Finish' }, { change: 1 }] })
  ).toThrow(/turn 1.*change/);
});

test('preserves the final state when changing another control resets a field', () => {
  const linked = (value: number) =>
    answer(value).replace(
      '   <metric',
      '   <input type="range" label="Cartons" min={1} max={12} value={boxes} onChange={setBoxes} />\n   <metric'
    );
  const edit = {
    answer: linked(4),
    checks: [...first.checks, { control: 'Cartons' }, { change: 5 }],
  };
  expect(run(edit, { ...next, answer: linked(5) })).toEqual({
    turns: 2,
    edits: 2,
  });
  expect(() => run(edit, { ...next, answer: linked(7) })).toThrow(
    /turn 2.*preserved/
  );
});

test('wrong outputs, inert controls and partial trajectories fail', () => {
  expect(() =>
    run({ ...first, checks: [{ metric: 'Mugs', text: '25' }] })
  ).toThrow(/turn 1.*metric/i);
  expect(() =>
    run({ ...first, answer: answer(4).replace('boxes * 6', '24') })
  ).toThrow(/turn 1/i);
  expect(() =>
    run({ ...first, answer: answer(4).replace('setBoxes}', '() => {}}') })
  ).toThrow(/turn 1/i);
  expect(() =>
    run({ ...first, answer: [answer(4), answer(4)].join('\n\n') })
  ).toThrow(/turn 1/i);
  expect(() =>
    run({ ...first, checks: [{ control: 'Boxes' }, { change: 15 }] })
  ).toThrow(/turn 1/i);
  expect(() => run({ ...first, checks: [{ changed: true }] })).toThrow(
    /turn 1/i
  );
  expect(() => run({ ...first, checks: [{ plain: answer(4) }] })).toThrow(
    /turn 1/i
  );
  expect(() => run({ ...first, checks: [] })).toThrow();
  expect(() => run()).toThrow();
});

test('errors do not expose raw answers or test inputs', () => {
  expect(() =>
    run({ ...first, answer: answer(4).replace('boxes * 6', 'PRIVATE_MARKER') })
  ).toThrow(/^Answer UI turn 1: invalid answer$/);
  expect(() =>
    run({ answer: 'PRIVATE_MARKER', checks: [{ unknown: 'PRIVATE_MARKER' }] })
  ).toThrow(/^Invalid Answer UI trajectory$/);
});
