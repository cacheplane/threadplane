import { expect, test, vi } from 'vitest';
import { answerUiLimits } from '@threadplane/content/messages';
import { describeAnswers, type ReplyReport } from '../eval/describe.mjs';
import { compareRuns, compareTurn } from '../eval/golden.mjs';
import * as matrix from '../eval/matrix.mjs';

const everyday = matrix.loadMatrix().filter((t) => t.suite === 'everyday');
const books = everyday.filter((t) => t.id === 'data-probability-04')[0];
const [question] = matrix.questionsFor([books]);
const block = (body: string) => '```answer-ui-v1\nfunction Answer() {\n' + body + '\n}\n```';
const run = async (texts: string[]) => describeAnswers([{
  ...question,
  replies: texts.map((text, i) => ({ question: question.turns[i], text, marks: [], ms: 0 })),
}]);

test('a completion limit counts only the new words, with or without the supplied sentence opening', async () => {
  const [reply] = await run(['there was more time.']);
  const original = books.turns[0];
  const turn = { ...original, ideal: {
    ...original.ideal, format: 'prose' as const, interactions: [], maxWords: 4, completionPrefix: 'It worked because',
  } };
  const check = (prose: string) => compareTurn(turn, { ...reply, prose }).failures;
  expect(check('there was more time.')).toEqual([]);
  expect(check('It worked because there was more time.')).toEqual([]);
  expect(check('“It worked because there was more time.”')).toEqual([]);
  expect(check('It worked because there was much more time.')).toEqual(['word limit exceeded']);
  expect(check('Answer: It worked because there was more time.')).toEqual(['word limit exceeded']);
  expect(check('It worked becausesomething else changed.')).toEqual(['word limit exceeded']);
  expect(check('“It worked because…”')).toEqual(['missing completion']);
  expect(check('It worked because')).toEqual(['missing completion']);
  const whole = { ...turn, ideal: { ...turn.ideal, completionPrefix: undefined } };
  expect(compareTurn(whole, { ...reply, prose: 'It worked because there was more time.' }).failures)
    .toEqual(['word limit exceeded']);
});

test('an exact answer can have the right format and length but the wrong value', async () => {
  const [reply] = await run(['2193']);
  const original = books.turns[0];
  const turn = { ...original, ideal: {
    ...original.ideal, format: 'prose' as const, interactions: [], exactText: '2193',
  } };
  expect(compareTurn(turn, reply).failures).toEqual([]);
  expect(compareTurn(turn, { ...reply, prose: '1462' }).failures).toEqual(['wrong value']);
});

test('a histogram and its follow-up preserve all observations across the bin-width control', async () => {
  expect(matrix.isHeld(books.id)).toBe(false);
  const data = 'const books = [0,3,4,5,5,6,9,10,12,14]\n';
  const replies = await run([
    block(data + 'return <stack><distribution label="Books" values={books} start={0} width={5} /></stack>'),
    'At width 3 there are five groups.\n\n' + block(data + `const [w,setW]=useState(3)
      return <stack>
        <input type="range" label="Width" min={1} max={5} step={1} value={w} onChange={setW} />
        <distribution label="Books" values={books} start={0} width={w} />
      </stack>`),
  ]);
  const counts = (lines: string[]) => lines.flatMap((line) => {
    const n = /, count (\d+)$/.exec(line);
    return n ? [Number(n[1])] : [];
  });
  expect(counts(replies[0].blocks[0].outline)).toEqual([3, 4, 3]);
  const changed = replies[1].blocks[0];
  expect(counts(changed.outline)).toEqual([1, 4, 1, 2, 2]);
  expect(counts(changed.probes.find((p) => p.did.endsWith('→ 5'))?.now ?? [])).toEqual([3, 4, 3]);
  expect(compareRuns([question], [replies, replies.slice(0, 1)])).toMatchObject({
    turns: 2, passedEveryRun: 1, runs: [
      { passed: 2, failures: {}, interactions: { expected: 1, changed: 1 } },
      { passed: 1, failures: { 'missing or failed reply': 1 }, interactions: { expected: 1, unavailable: 1 } },
    ],
  });
});

test('flags impossible prose and interaction targets once without changing scores', async () => {
  const [reply] = await run(['Copy this.']);
  const turn = books.turns[0];
  const panel = [{ ...books, turns: [{
    ...turn,
    ideal: { ...turn.ideal, format: 'prose' as const, interactions: ['Copy the text.'] },
  }] }];
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const result = compareRuns(matrix.questionsFor(panel), [[reply], [reply]]);
    expect(result.proseWithInteraction).toBe(1);
    expect(result.outcomes.conflictingTarget).toBe(1);
    expect(result.passedEveryRun).toBe(0);
    expect(result.runs[0].failures).toEqual({ 'no observed change': 1 });
  } finally {
    mock.mockRestore();
  }
});

test('separates missing blocks from execution errors across attempts', async () => {
  const [chart, prose] = await run([block('return <metric label="Count" value={10} />'), 'Five groups.']);
  const words = { ...chart, blocks: [], prose: 'Ten readers.' };
  const broken = { ...chart, blocks: [{ ...chart.blocks[0], failure: 'invalid' }] };
  const report = compareRuns([question], [[words, prose], [broken, prose]]);
  expect(report.outcomes).toEqual({
    passed: 0, formatOnly: 1, generationOnly: 0, both: 1, unavailable: 0, conflictingTarget: 0,
  });
  expect(report.threads).toEqual({ total: 1, passedEveryRun: 0 });
  expect(compareRuns([question], [[broken]]).outcomes).toMatchObject({ generationOnly: 1, unavailable: 1 });
});

test('source-code fences stay inert and diagnostic runs cannot pass for full threads', async () => {
  const [sample, follow] = await run([
    block('return <metric label="Count" value={10} />').replace('answer-ui-v1', 'jsx'),
    'Five groups.',
  ]);
  const fixed = [sample, follow].map(r => ({ ...r, diagnostic: 'format' }));
  const result = compareRuns([question], [fixed, fixed]);
  expect(result.diagnostic).toBe('format');
  expect(result.runs[0].answersInCode).toBe(1);
  expect(result.runs[0].passed).toBe(0);
  expect(result).not.toHaveProperty('threads');
  expect(result).not.toHaveProperty('formatHistory');
  expect(result.mixedOmissions?.byPrevious).toEqual({});
  const routed = fixed.map(r => ({ ...r, diagnostic: 'routed' }));
  expect(compareRuns([question], [routed])).not.toHaveProperty('threads');
  expect(() => compareRuns([question], [fixed, routed])).toThrow(/separately/);
  expect(() => compareRuns([question], [fixed, [sample]])).toThrow(/separately/);
  const frozen = fixed.map(r => ({ ...r, instructionDigest: 'one' }));
  expect(compareRuns([question], [frozen]).instructionDigest).toBe('one');
  expect(() => compareRuns([question], [frozen, [{ ...fixed[0], instructionDigest: 'two' }]])).toThrow(/snapshot/);
});

test('format directions distinguish a missing block from an unchanged one', async () => {
  const [chart, prose] = await run([block('return <metric label="Count" value={10} />'), 'Five groups.']);
  const [absent, staticChart, interrupted, empty] = compareRuns([question], [
    [{ ...chart, prose: 'Ten readers.' }, prose],
    [chart, { ...prose, blocks: chart.blocks, prose: '[interactive block 1]' }],
    [{ ...chart, error: 'Provider stopped' }],
    [{ ...chart, messageFailure: 'message too large' }, { ...prose, prose: '  ' }],
  ]).runs;
  expect(absent).toMatchObject({
    passed: 0,
    coverage: { answered: 2 },
    formatMisses: { 'block → prose+block': 1, 'prose+block → prose': 1 },
    failures: { 'wrong format': 2, 'no observed change': 1 },
    interactions: { expected: 1, noBlock: 1, unchangedBlock: 0 },
  });
  expect(staticChart).toMatchObject({
    passed: 1,
    stages: { first: { turns: 1, passed: 1 }, followup: { turns: 1, passed: 0 } },
    formatMisses: { 'prose+block → block': 1 },
    interactions: { noBlock: 0, unchangedBlock: 1 },
  });
  expect(interrupted.coverage).toEqual({ answered: 0, missing: 1, errors: 1, rejected: 0, empty: 0 });
  expect(interrupted.formatMisses).toEqual({});
  expect(empty.coverage).toMatchObject({ answered: 0, rejected: 1, empty: 1 });
  expect(empty.formatMisses).toEqual({ 'prose+block → empty': 1 });
});

test('repeated format misses count turns once and exclude incomplete comparisons', async () => {
  const [chart, prose] = await run([block('return <metric label="Count" value={10} />'), 'Five groups.']);
  const extra = { ...chart, prose: 'Ten readers.' };
  const missing = { ...prose, error: 'Interrupted' };
  const pair = (second: ReplyReport[]) => compareRuns([question], [[extra, prose], second]).formatConsistency;
  expect(pair([chart, prose])).toEqual({
    correct: 0, varied: 1, unavailable: 0, repeatedMisses: { 'prose+block → prose': 1 },
  });
  expect(pair([extra, missing])).toEqual({
    correct: 0, varied: 0, unavailable: 1, repeatedMisses: { 'block → prose+block': 1 },
  });
  expect(compareRuns([question], [[chart, prose], [chart]]).formatConsistency).toEqual({
    correct: 1, varied: 0, unavailable: 1, repeatedMisses: {},
  });
  expect(compareRuns([question], [[chart, prose]]).formatConsistency).toBeUndefined();
  expect(compareRuns([question], [[chart, prose]]).formatHistory).toBeUndefined();
});

test('recurring mixed omissions count comparable turns by prior delivery without exposing text', () => {
  const panel = (['programming', 'math'] as const).map((domain, n) => ({
    ...books, id: 'synthetic-scenario-' + n, domain,
    turns: Array.from({ length: n ? 3 : 8 }, (_, i) => ({
      ...books.turns[0], say: 'private question ' + i,
      ideal: {
        ...books.turns[0].ideal, elements: [],
        format: n && i === 2 ? 'prose' as const : 'prose+block' as const,
        interactions: i % 2 ? ['private action'] : [],
      },
    })),
  }));
  const card = { source: 'private source', outline: ['private'], parts: {}, controls: 0, probes: [] };
  const first = panel.flatMap(({ id, turns }, n) => turns.map(({ say }, i) => ({
    id, question: say, turn: i + 1, codeSamples: 0, ms: 0,
    prose: n && i === 0 ? '' : 'private reply',
    blocks: n ? (i === 0 ? [card] : []) : (i === 2 ? [card] : []),
  })));
  const second: ReplyReport[] = first.slice();
  second[4] = { ...first[4], blocks: [card] };
  second[6] = { ...first[6], error: 'private error' };
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const questions = matrix.questionsFor(panel);
    const result = compareRuns(questions, [first, second]);
    const counts = (compared: number, proseEveryRun: number) => ({ compared, proseEveryRun });
    expect(result.mixedOmissions).toEqual({
      byDomain: { programming: counts(7, 5), math: counts(2, 1) },
      byStage: { first: counts(2, 1), followup: counts(7, 5) },
      byInteraction: { required: counts(5, 5), none: counts(4, 1) },
      byPrevious: {
        prose: counts(3, 1), 'prose+block': counts(1, 1), block: counts(1, 1),
        varied: counts(1, 1), unavailable: counts(1, 1),
      },
    });
    expect(result.formatConsistency?.repeatedMisses['prose+block → prose']).toBe(6);
    expect(JSON.stringify(result)).not.toMatch(/private|synthetic-scenario/);
    expect(compareRuns(questions, [first]).mixedOmissions).toBeUndefined();
  } finally {
    mock.mockRestore();
  }
});

test('unwanted blocks recur even when the surrounding prose varies between runs', () => {
  const panel = (['programming', 'math'] as const).map((domain, n) => ({
    ...books, id: 'synthetic-scenario-' + n, domain,
    turns: Array.from({ length: n ? 3 : 10 }, (_, i) => ({
      ...books.turns[0], say: 'private question ' + i,
      ideal: {
        ...books.turns[0].ideal, elements: [],
        format: n && i === 1 ? 'block' as const : n && i === 2 ? 'prose+block' as const : 'prose' as const,
        interactions: i === 4 ? ['private action'] : [],
      },
    })),
  }));
  const card = { source: 'private source', outline: ['private'], parts: {}, controls: 0, probes: [] };
  const first = panel.flatMap(({ id, turns }, n) => turns.map(({ say }, i) => ({
    id, question: say, turn: i + 1, codeSamples: 0, ms: 0,
    prose: (n ? i === 1 : i === 0 || i === 4) ? '[interactive block 1]' : 'private reply',
    blocks: (n ? i === 0 : i === 5) ? [] : [card],
  })));
  const second: ReplyReport[] = first.slice();
  second[0] = { ...first[0], prose: 'private reply' };
  second[2] = { ...first[2], blocks: [] };
  second[3] = { ...first[3], error: 'private error' };
  second[7] = { ...first[7], messageFailure: 'private failure' };
  second[8] = { ...first[8], prose: ' ', blocks: [] };
  second.splice(9, 1);
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const questions = matrix.questionsFor(panel);
    const result = compareRuns(questions, [first, second]);
    const counts = (compared: number, blockEveryRun: number) => ({ compared, blockEveryRun });
    expect(result.unwantedBlocks).toEqual({
      byDomain: { programming: counts(6, 4), math: counts(1, 0) },
      byStage: { first: counts(2, 1), followup: counts(5, 3) },
      byInteraction: { required: counts(1, 1), none: counts(6, 3) },
      byPrevious: {
        varied: counts(1, 1), 'prose+block': counts(1, 0), unavailable: counts(1, 1),
        block: counts(1, 0), prose: counts(1, 1),
      },
    });
    expect(result.formatConsistency).toEqual({
      correct: 4, varied: 2, unavailable: 4,
      repeatedMisses: { 'prose → prose+block': 2, 'prose → block': 1 },
    });
    expect(JSON.stringify(result)).not.toMatch(/private|synthetic-scenario/);
    expect(compareRuns(questions, [first]).unwantedBlocks).toBeUndefined();
  } finally {
    mock.mockRestore();
  }
});

test('prose order is an aggregate diagnostic for mixed replies with known order', async () => {
  const card = block('return <metric label="Count" value={3} />');
  const texts = [
    'Before\n\n' + card + '\nAfter',
    '\n\t\n' + card + '\n\nAfter',
    ' \n \n' + card + '\n\n' + card + '\nAfter',
    card + '\n \n',
    'No block',
    card + '\nAfter',
  ];
  const turns = texts.map((_, i) => ({
    ...books.turns[0], say: 'Synthetic ' + i,
    ideal: { ...books.turns[0].ideal, format: i === 5 ? 'block' as const : 'prose+block' as const, interactions: [] },
  }));
  const panel = [{ ...books, id: 'synthetic-scenario-0', turns }];
  const [q] = matrix.questionsFor(panel);
  const replies = await describeAnswers([{
    ...q, replies: texts.map((text, i) => ({ question: q.turns[i], text, marks: [], ms: 0 })),
  }]);
  expect(replies.map((r) => r.proseBeforeBlock)).toEqual([true, false, false, undefined, undefined, false]);
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const old = replies.map((r) => ({ ...r, proseBeforeBlock: undefined }));
    const result = compareRuns([q], [replies, old]);
    expect(result.runs.map((r) => r.proseOrder)).toEqual([
      { checked: 3, afterOnly: 2 }, { checked: 0, afterOnly: 0 },
    ]);
    expect(result.passedEveryRun).toBe(3);
    expect(result.runs.every((r) => !('details' in r))).toBe(true);
    expect(JSON.stringify(result)).not.toContain(q.id);
  } finally {
    mock.mockRestore();
  }
});

test('format history compares targets separately from the previous answers and stays redacted', async () => {
  const [chart, prose] = await run([block('return <metric label="Count" value={10} />'), 'Five groups.']);
  const panel = ['synthetic-a', 'synthetic-b'].map((id) => ({
    ...books, id, turns: [books.turns[0], books.turns[1], books.turns[1]],
  }));
  const replies = panel.flatMap(({ id, turns }, thread) => turns.map(({ say }, i) => ({
    ...(thread === 1 && i === 0 ? prose : chart), id, question: say, turn: i + 1,
  })));
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const questions = matrix.questionsFor(panel);
    const result = compareRuns(questions, [replies, replies.slice(0, -1)]);
    // Both threads need a new format on turn two. Only the first actually repeats its prior answer.
    expect(result.formatHistory).toEqual({
      first: { compared: 2, repeatedMisses: 1, matchedPrevious: 0 },
      changedTarget: { compared: 2, repeatedMisses: 2, matchedPrevious: 1 },
      sameTarget: { compared: 1, repeatedMisses: 1, matchedPrevious: 1 },
    });
    expect(result.runs.every((r) => !('details' in r))).toBe(true);
    expect(JSON.stringify(result)).not.toContain('synthetic-');
    const varied = [{ ...replies[0], prose: 'A different first message.' }, ...replies.slice(1)];
    expect(compareRuns(questions, [replies, varied]).formatHistory?.changedTarget.matchedPrevious).toBe(0);
  } finally {
    mock.mockRestore();
  }
});

test('a visually plausible answer can still lack an edit, fail to run, or overbuild a prose turn', async () => {
  const [r] = await run([block('return <stack><metric label="Count" value={10} /></stack>')]);
  const follow = books.turns[1];
  const reply: ReplyReport = { ...r, question: follow.say, turn: 2, prose: 'Five groups.\n[interactive block 1]' };
  expect(compareTurn(follow, reply).failures).toEqual(['no observed change']);
  expect(compareTurn(books.turns[0], r).review).toContain('new:histogram');
  expect(compareTurn({ ...follow, ideal: { ...follow.ideal, format: 'prose', interactions: [] } }, reply).failures)
    .toEqual(['wrong format']);
  const [broken] = await run([block('return <stack><strip numerator={1} denominator={0} /></stack>')]);
  expect(compareTurn(books.turns[0], broken).failures).toContain('broken block');
  expect(compareTurn(books.turns[0], { ...r, blocks: [], unparsedFence: undefined, prose: '```answer-ui-v1\nunfinished' }).failures)
    .toContain('unparsed fence');
  expect(() => compareRuns([question], [[r, r]])).toThrow(/duplicate/);
  expect(() => compareRuns([question], [[{ ...r, question: 'stale' }]])).toThrow(/changed/);
});

test('a changed field alone cannot pass, while removing output counts even with no new lines', async () => {
  const [frozen, removed] = await run([
    block(`const [w,setW] = useState(3)
      return <stack>
        <input type="range" label="Width" min={1} max={5} value={w} onChange={setW} />
        <distribution label="Books" values={[0,3,4,5,5,6,9,10,12,14]} start={0} width={3} />
      </stack>`),
    'Hide the draft.\n' + block(`const [on,setOn] = useState(true)
      return <stack><button onPress={() => setOn(false)}>Hide</button>{on && <text>Draft</text>}</stack>`),
  ]);
  const follow = books.turns[1];
  const reply = { ...frozen, question: follow.say, turn: 2, prose: 'Width is adjustable.' };
  const slider = reply.blocks[0];
  expect(slider.probes[0].now).toHaveLength(1);
  expect(compareTurn(follow, reply).failures).toEqual(['no observed change']);
  expect(removed.blocks[0].probes).toMatchObject([{ now: [], outputChanged: true }]);
  expect(compareTurn(follow, removed).failures).toEqual([]);
  const failed = { ...slider, probes: [{ did: 'Width → 5', now: ['FAILED: stopped'] }] };
  expect(compareTurn(follow, { ...reply, blocks: [failed] }).failures).toEqual(['failed edit', 'no observed change']);
});

test('a table must change the result beyond highlighting the selected row', async () => {
  const table = (amount: string) => 'Select an order.\n' + block(`const [i,setI] = useState(0)
    return <stack>
      <table columns={["Order","Stock"]} rows={[["First",12],["Second",${amount}]]}
        mark={i} onMark={setI} />
    </stack>`);
  const [highlight, result] = await run([table('12'), table('12 - i * 2')]);
  const follow = books.turns[1];
  expect(compareTurn(follow, { ...highlight, question: follow.say }).failures).toEqual(['no observed change']);
  expect(compareTurn(books.turns[1], result).failures).toEqual([]);
});

test('a result can require several fields, but their selected values alone do not count', async () => {
  const form = (value: string) => 'Choose a size and color.\n' + block(`const [size,setSize] = useState("Choose")
    const [color,setColor] = useState("Choose")
    return <stack>
      <select label="Size" options={["Choose","Small"]} value={size} onChange={setSize} />
      <select label="Color" options={["Choose","Blue"]} value={color} onChange={setColor} />
      <text>{${value}}</text>
    </stack>`);
  const [working, inert] = await run([
    form('size === "Small" && color === "Blue" ? "In stock" : "Choose both"'),
    form('"Choose both"'),
  ]);
  const { probes } = working.blocks[0];
  expect(probes.map((p) => p.outputChanged)).toEqual([false, false, true]);
  expect(probes[2].did).toBe('Size → "Small" then Color → "Blue"');
  expect(probes[2].now).toContain('text: "In stock"');
  const follow = books.turns[1];
  expect(compareTurn(follow, { ...working, question: follow.say }).failures).toEqual([]);
  expect(inert.blocks[0].probes.map((p) => p.outputChanged)).toEqual([false, false, false]);
  expect(compareTurn(books.turns[1], inert).failures).toEqual(['no observed change']);
});

test('a cycle can have identical ends but different output at an interior step', async () => {
  const make = (label: string) => block(`const [x,setX] = useState(0)
    return <stack>
      <input type="range" label="Day" min={0} max={29.52} step={0.18} value={x} onChange={setX} />
      <text>{${label}}</text>
    </stack>`);
  const [cycle, inert] = await run([make('x > 0 && x < 29.52 ? "Changing" : "New"'), make('"New"')]);
  expect(cycle.blocks[0].probes).toMatchObject([
    { did: 'Day → 29.52', outputChanged: false },
    { did: 'Day → 14.76', outputChanged: true },
  ]);
  expect(inert.blocks[0].probes.map((p) => p.outputChanged)).toEqual([false, false, false]);
});

test('a wheel can complete whole turns at both ends and the midpoint', async () => {
  const time = '<input type="range" label="Time" min={0} max={1} step={0.01} value={time} onChange={setTime} />';
  const speed = '<input type="range" label="Speed" min={0} max={4} value={speed} onChange={setSpeed} />';
  const wheel = (angle: string, inputs = time + speed) => block(`const [time,setTime] = useState(0)
    const [speed,setSpeed] = useState(2)
    const angle = ${angle}
    return <stack>
      ${inputs}
      <svg width={100} height={100} label="Wheel">
        <circle cx={50 + 40 * Math.cos(angle)} cy={50 + 40 * Math.sin(angle)} r={4} fill="ink" />
      </svg>
    </stack>`);
  const reset = '<button onPress={() => setTime(0)}>Reset</button>';
  const rotation = '2 * Math.PI * speed * time';
  const [moving, idle, reversed] = await run([
    wheel(rotation), wheel('0'), wheel(rotation, speed + time),
  ]);
  const probes = moving.blocks[0].probes;
  expect(probes.slice(0, -1).every(p => p.outputChanged === false)).toBe(true);
  expect(probes.at(-1)).toMatchObject({ did: 'Time → 0.01', outputChanged: true });
  expect(probes.at(-1)?.now.some(line => line.includes('circle'))).toBe(true);
  expect(reversed.blocks[0].probes.slice(-2)).toMatchObject([
    { did: 'Speed → 3', outputChanged: false },
    { did: 'Time → 0.01', outputChanged: true },
  ]);
  expect(idle.blocks[0].probes.slice(-2)).toMatchObject([
    { did: 'Time → 0.01', outputChanged: false },
    { did: 'Speed → 3', outputChanged: false },
  ]);
  expect(compareTurn(books.turns[1], idle).failures).toContain('no observed change');
  const [oneLeft, full] = await run([
    wheel('0', reset.repeat(17) + time + speed),
    wheel('0', reset.repeat(18) + time + speed),
  ]);
  // Four slider edits, 18 presses and the two-field probe use all 24 edits.
  expect(oneLeft.blocks[0].probes).toHaveLength(23);
  expect(oneLeft.blocks[0].probes.at(-1)?.did).toBe('Time → 0.01');
  expect(full.blocks[0].probes).toHaveLength(23);
  expect(full.blocks[0].probes.at(-1)?.did).toBe('Time → 1 then Speed → 0');
});

test('the 24-edit budget counts typing and Enter separately even in one probe', async () => {
  const reset = '<button onPress={() => setDraft("")}>Reset</button>';
  const [reply] = await run([block(`const [draft,setDraft] = useState("")
    return <stack>
      <input type="text" label="Title" value={draft} onChange={setDraft} onEnter={setDraft} />
      ${reset.repeat(21)}
    </stack>`)]);
  const { probes } = reply.blocks[0];
  expect(probes.filter(p => p.did.endsWith('then Enter'))).toHaveLength(1);
  expect(probes).toHaveLength(23);
});

test('changing an unseen sample or a skipped line cannot stand in for a visible edit', async () => {
  const [r] = await run([block(`const [x,setX] = useState(2)
    return <stack>
      <input type="range" label="Count" min={1} max={3} value={x} onChange={setX} />
      <distribution label="Books" values={[x,3,4,7,7]} start={0} width={5} />
      <code lines={["Start","Count " + x,"Finish"]} skip={[2]} />
    </stack>`)]);
  expect(r.blocks[0].probes.map((p) => p.outputChanged)).toEqual([false, false]);
});

test('text probes respect the field length and try Enter from the original value', async () => {
  const [typed, rejected] = await run([
    block(`const [s,setS] = useState("A")
      const [draft,setDraft] = useState("")
      const [sent,setSent] = useState("")
      return <stack>
        <input type="text" label="Heading" maxLength={3} value={s} onChange={setS} onEnter={setSent} />
        <input type="text" label="Body" value={draft} onChange={setDraft} onEnter={setSent} />
        <metric label="Length" value={s.length} /><text>{"Sent " + sent}</text>
      </stack>`),
    'Change the position.\n' + block(`const [s,setS] = useState("5")
      return <stack>
        <input type="text" label="Place" value={s} onChange={setS} />
        <svg width={90} height={9} label="S"><circle cx={Number(s)} cy={4} r={3} fill="ink" /></svg>
      </stack>`),
  ]);
  const { probes, controls } = typed.blocks[0];
  expect(controls).toBe(2);
  expect(probes.find((p) => p.did === 'Heading → Enter')).toMatchObject({ now: ['text: "Sent A"'], outputChanged: true });
  expect(probes.find((p) => p.did === 'Body → Enter')?.outputChanged).toBe(false);
  expect(probes.find((p) => p.did.endsWith('then Enter'))?.outputChanged).toBe(true);
  expect(probes.flatMap((p) => p.now)).toContain('metric "Length" = "3"');
  expect(rejected.blocks[0].probes.some((p) => p.refused)).toBe(true);
  expect(compareTurn(books.turns[1], rejected).failures).toEqual(['failed edit']);
});

test('only root fences become blocks and the same limits apply as in chat', async () => {
  const sample = block('return <stack><metric label="Count" value={10} /></stack>');
  const limits = answerUiLimits();
  const [valid, nested, unknown, unclosed, tooMany, tooLong] = await describeAnswers([{
    ...question,
    replies: [
      sample.replaceAll('```', '~~~').replaceAll('\n', '\r\n'),
      '~~~md\n' + sample + '\n~~~',
      sample.replace('answer-ui-v1', 'answer-ui-v2'),
      sample.slice(0, -4),
      Array(limits.blocks + 1).fill(sample).join('\n\n'),
      sample + ' '.repeat(limits.messageUnits),
    ].map((text) => ({ question: question.turns[0], text, marks: [], ms: 0 })),
  }]);
  const failures = (r: ReplyReport) => compareTurn(books.turns[0], r).failures;
  expect(failures(valid)).toEqual([]);
  expect(nested).toMatchObject({ codeSamples: 1, blocks: [] });
  expect(failures(nested)).toEqual(['wrong format']);
  expect(failures(unknown)).toContain('unparsed fence');
  expect(unclosed.blocks[0].failure).toBe('unclosed');
  expect(failures(unclosed)).toContain('broken block');
  expect(tooMany.blocks.at(-1)?.failure).toBe('limit');
  expect(failures(tooMany)).toContain('broken block');
  expect(failures(tooLong)).toEqual(['message too large']);
});

test('short copy has to fit the explicit word or character budget', async () => {
  const subject = everyday.find((t) => t.id === 'editing-clarity-01')?.turns[2];
  const heading = everyday.flatMap((t) => t.turns).find((t) => t.ideal.maxCharacters === 23);
  if (!subject || !heading) throw Error('Missing short copy examples');
  const [r] = await run(['Plain text.']);
  const check = (turn: typeof subject, prose: string) =>
    compareTurn(turn, { ...r, question: turn.say, prose }).failures;
  expect(check(subject, '  Send slide titles by Friday noon  ')).toEqual([]);
  expect(check(subject, 'Please send slide titles by Friday noon')).toEqual(['word limit exceeded']);
  expect(check(subject, 'Slide titles — due Friday at 12')).toEqual([]);
  expect(check(heading, '📚'.repeat(23))).toEqual([]);
  expect(check(heading, '📚'.repeat(24))).toEqual(['character limit exceeded']);
});

test('only aggregate counts are exposed if a batch includes held conversations', () => {
  const [held] = matrix.questionsFor(everyday.filter((t) => matrix.isHeld(t.id)));
  const rejected: ReplyReport = {
    id: held.id, turn: 1, question: held.turns[0], prose: '', blocks: [], codeSamples: 0, ms: 0,
    messageFailure: 'private reason',
  };
  const result = compareRuns([question, held], [[rejected]]);
  expect(result.runs[0]).not.toHaveProperty('details');
  expect(result.runs[0].failures['message rejected']).toBe(1);
  expect(JSON.stringify(result)).not.toContain('private reason');
  expect(JSON.stringify(result)).not.toContain(held.id);
  expect(result.turns).toBe(held.turns.length + question.turns.length);
});
