import { readFileSync } from 'node:fs';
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

test('executes the shared TypeScript and Python replay fixture', () => {
  const fixture = new URL(
    '../../../fixtures/generative-ui/answer-ui-test-trajectory.json',
    import.meta.url
  );
  expect(
    testTrajectory(JSON.parse(readFileSync(fixture, 'utf8')), engine)
  ).toEqual({
    turns: 2,
    edits: 2,
  });
});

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
  const checks = [...next.checks, { range: 'Finish' }];
  expect(run(edit, { checks, answer: menu('Gloss', options) })).toEqual({
    turns: 2,
    edits: 1,
  });
  expect(() =>
    run(edit, { checks, answer: menu('Gloss', ['Gloss', 'Satin']) })
  ).toThrow(/turn 2.*range/);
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

const timer = (n: number, hint = 'mm:ss') =>
  answer(n).replace(
    '<metric label="Mugs" value={boxes * 6} />',
    '<metric label="Time" detail="' + hint + '" value={boxes + ":04"} />'
  );

test('elapsed seconds are opt-in and literal metrics stay exact', () => {
  const elapsed = { duration: 'Time', seconds: 244 };
  const checks = [
    elapsed,
    { metric: 'Time', text: '4:04' },
    { control: 'Boxes' },
    { change: 6 },
    { duration: 'Time', seconds: 364 },
  ];
  expect(run({ answer: timer(4), checks })).toEqual({ turns: 1, edits: 1 });
  expect(() => run({ answer: timer(4, 'Time of day'), checks })).toThrow(
    /duration/
  );
  expect(() => run({ answer: timer(5), checks })).toThrow(/duration/);
  expect(() =>
    run({ answer: timer(4), checks: [{ metric: 'Time', text: 244 }] })
  ).toThrow(/metric/);
});

const form = (n: number, proof = false, extra = false) =>
  answer(n)
    .replace(
      ' return <stack>',
      [
        ' const [proof, setProof] = useState(' + proof + ')',
        ...(extra ? [' const [spares, setSpares] = useState(0)'] : []),
        ' return <stack>',
        '   <input type="checkbox" label="Proof" checked={proof} onChange={setProof}/>',
        ...(extra
          ? [
              '   <input type="range" label="Spares" min={0} max={4} value={spares} onChange={setSpares}/>',
            ]
          : []),
      ].join('\n')
    )
    .replace(
      'boxes * 6',
      'boxes * 6 + (proof ? 1 : 0)' + (extra ? ' + spares' : '')
    );

test('checks named siblings, added defaults and live outputs independently', () => {
  const start = { ...first, answer: form(4) };
  const checks = [
    { preserved: ['Boxes', 'Proof'] },
    { range: 'Boxes' },
    { controlValue: 'Proof', value: false },
    { newControl: 'Spares', allowed: [0, 1] },
    { control: 'Spares' },
    { change: 2 },
    { controlValue: 'Spares', value: 2 },
    { changed: true },
    { metric: 'Mugs', text: 44 },
  ];
  const answer = form(7, false, true);
  expect(run(start, { answer, checks })).toEqual({ turns: 2, edits: 2 });
  // No-argument preservation still checks edited fields only.
  expect(run(start, { ...next, answer: form(7, true) })).toEqual({
    turns: 2,
    edits: 1,
  });
  expect(() => run(start, { answer: form(7, true, true), checks })).toThrow(
    /turn 2.*preserved/
  );
  expect(() =>
    run(start, { answer: answer.replace('useState(0)', 'useState(3)'), checks })
  ).toThrow(/turn 2.*newControl/);
  for (const check of [
    { newControl: 'Spares', allowed: ['0'] },
    { newControl: 'Proof', allowed: [false, true] },
    { controlValue: 'Proof', value: 0 },
    { preserved: ['Spares'] },
  ]) {
    expect(() => run(start, { answer, checks: [check] })).toThrow(/turn 2/);
  }
  for (const check of checks
    .slice(0, 4)
    .filter((item) => !('controlValue' in item))) {
    expect(() => run(start, { answer, checks: [...checks, check] })).toThrow(
      /turn 2/
    );
  }
});

test('explicit settings may change while all prior numeric stops remain available', () => {
  const start = {
    answer: answer(5),
    checks: [{ controlValue: 'Boxes', value: 5 }],
  };
  const checks = [{ controlValue: 'Boxes', value: 7 }, { range: 'Boxes' }];
  expect(
    run(start, {
      answer: answer(7).replace('max={12}', 'max={15} step={0.5}'),
      checks,
    })
  ).toEqual({
    turns: 2,
    edits: 0,
  });
  for (const bounds of ['max={9}', 'max={13} step={2}']) {
    expect(() =>
      run(start, { answer: answer(7).replace('max={12}', bounds), checks })
    ).toThrow(/turn 2.*range/);
  }
});

test('range checks distinguish an extra endpoint from a lost endpoint', () => {
  const grid = (max: number) =>
    answer(7).replace('max={12}', `max={${max}} step={3}`);
  const first = { answer: grid(10), checks: [{ controlValue: 'Boxes', value: 7 }] };
  const next = { answer: grid(12), checks: [{ range: 'Boxes' }] };
  expect(run(first, next)).toEqual({ turns: 2, edits: 0 });
  expect(() => run({ ...first, answer: grid(11) }, next)).toThrow(/turn 2.*range/);
});

test('an out-of-bounds seed cannot conceal a lost stop in either turn', () => {
  const checks = [{ range: 'Boxes' }];
  for (const [seed, bound, replacement] of [
    [12, 'max={12}', 'max={8}'],
    [1, 'min={1}', 'min={3}'],
  ] as const) {
    const start = {
      answer: answer(seed),
      checks: [{ controlValue: 'Boxes', value: seed }],
    };
    const narrowed = answer(seed).replace(bound, replacement);
    // The renderer initially widens the bounds to fit this seed.
    expect(run(start, { answer: narrowed, checks: start.checks })).toEqual({
      turns: 2,
      edits: 0,
    });
    expect(() => run(start, { answer: narrowed, checks })).toThrow(
      /turn 2.*range/
    );
    expect(() =>
      run({ ...start, answer: narrowed }, { answer: answer(seed), checks })
    ).toThrow(/turn 2.*range/);
  }
});

test('declines a dynamic range that only looks complete in the opening frame', () => {
  for (const bounds of [
    'max={boxes === 7 ? 8 : 12}',
    'max={12} disabled={boxes === 7}',
    'max={12} step={boxes === 7 ? 2 : 1}',
  ]) {
    expect(() =>
      run(first, {
        answer: answer(4).replace('max={12}', bounds),
        checks: [{ range: 'Boxes' }],
      })
    ).toThrow(/turn 2.*range/);
  }
});

test('new checks reject empty labels, ambiguous declarations and untyped durations', () => {
  for (const check of [
    { preserved: [] },
    { preserved: ['Boxes', 'Boxes'] },
    { range: '' },
    { newControl: 'Boxes', allowed: [] },
    { duration: 'Time', seconds: 2.5 },
    { duration: 'Time', seconds: '244' },
    { controlValue: 'Boxes', value: 7, extra: 'PRIVATE_MARKER' },
  ]) {
    expect(() => run({ ...first, checks: [check] })).toThrow(
      /^Invalid Answer UI trajectory$/
    );
  }
});
