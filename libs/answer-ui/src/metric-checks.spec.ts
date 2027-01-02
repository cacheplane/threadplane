import { assert, expect, test } from 'vitest';
import { describeAnswers, type ReplyReport } from '../eval/describe.mjs';
import { compareRuns, compareTurn, passesStrict } from '../eval/golden.mjs';
import { isHeld, loadMatrix, questionsFor, type MatrixTurn } from '../eval/matrix.mjs';
import { references } from '../eval/reference.mjs';

const check = { control: 'Amount', from: 0, to: 2, metric: 'Double', before: '0', after: '4' };
const turn: MatrixTurn = {
  say: 'Double this number.', intent: 'calculate', dependsOn: [],
  ideal: {
    format: 'block', elements: [{ kind: 'metric', purpose: 'Show twice the input.' }],
    defaults: 'Zero', why: '', layout: '', interactions: ['Move to two.'],
    mustBeTrue: ['The answer is twice the input.'], metricChecks: [check],
  },
};
async function describe(value: string, extra = '', input = 'x') {
  const text = [
    '```answer-ui-v1', 'function Answer() {', 'const [x, setX] = useState(0)',
    'return <stack>',
    `<input type="range" label="Amount" min={0} max={2} value={${input}} onChange={setX} />`,
    `<metric label="Double" value={${value}} detail="twice the amount" />`,
    extra, '</stack>', '}', '```',
  ].join('\n');
  const [reply] = await describeAnswers([{
    id: 'double', domain: 'math', need: 'Double a number', turns: [turn.say],
    replies: [{ question: turn.say, text, marks: [], ms: 0 }],
  }]);
  return reply;
}

test('a changed metric must be correct at the specified input, including its sign', async () => {
  const good = await describe('x * 2');
  const wrong = await describe('-x * 2', '<metric label="Other" value={x * 2} />');
  expect(compareTurn(turn, good)).toMatchObject({ failures: [], metricCheck: 'correct' });
  expect(wrong.blocks[0].probes[0].outputChanged).toBe(true);
  expect(compareTurn(turn, wrong)).toMatchObject({ failures: ['wrong metric value'], metricCheck: 'incorrect' });
  const wrongStart = await describe('x === 0 ? 1 : x * 2');
  expect(compareTurn(turn, wrongStart).metricCheck).toBe('incorrect');
  const manual = { ...turn, ideal: { ...turn.ideal, metricChecks: undefined } };
  expect(compareTurn(manual, wrong)).toMatchObject({ failures: [], metricCheck: 'unscored' });
});

test('the requested control must reach its target even if the result looks correct', async () => {
  const clamped = await describe('x * 2', '', 'Math.min(x, 1)');
  const wrongStart = await describe('x * 2', '', 'Math.max(x, 1)');
  expect(compareTurn(turn, clamped).metricCheck).toBe('incorrect');
  expect(compareTurn(turn, wrongStart).metricCheck).toBe('incorrect');
});

test('an unsampled edit, ambiguous label, failed edit or legacy outline cannot prove a metric', async () => {
  const good = await describe('x * 2');
  const ambiguous = await describe('x * 2', '<metric label="Double" value={-x * 2} />');
  const missing = (reply: ReplyReport) => {
    expect(compareTurn(turn, reply).metricCheck).toBe('unavailable');
    expect(compareTurn(turn, reply).failures).toContain('missing metric evidence');
  };
  missing(ambiguous);
  const block = good.blocks[0];
  missing({ ...good, blocks: [block, block] });
  missing({ ...good, blocks: [{ ...block, initial: undefined }] });
  missing({ ...good, blocks: [{ ...block, probes: block.probes.map(p => ({ ...p, refused: true })) }] });
  missing({ ...good, blocks: [{ ...block, probes: block.probes.filter(p => p.numericEdit?.to !== 2) }] });
  const legacy = { ...good, blocks: [{
    ...block, initial: undefined, probes: block.probes.map(p => ({ ...p, numericEdit: undefined })),
  }] };
  const manual = { ...turn, ideal: { ...turn.ideal, metricChecks: undefined } };
  expect(compareTurn(manual, legacy)).toMatchObject({ failures: [], metricCheck: 'unscored' });
});

test('open metric checks survive a saved description and count turns separately from edits', async () => {
  const example = references().find(a => a.id === 'science-cloud-cover');
  assert.isDefined(example, 'Expected the cloud cover reference conversation');
  const reports: ReplyReport[] = JSON.parse(JSON.stringify(await describeAnswers([example])));
  const wrong = structuredClone(example);
  wrong.replies[1].text = wrong.replies[1].text.replace('change < 0 ? "−"', 'change < 0 ? "+"');
  const [questions] = questionsFor(loadMatrix().filter(t => t.id === example.id));
  const failed = await describeAnswers([wrong]);
  const result = compareRuns([questions], [reports, failed, reports.slice(0, 1)]);
  expect(result.runs.map(r => r.metricChecks)).toEqual([
    { correct: 1, incorrect: 0, unavailable: 0, unscored: 2 },
    { correct: 0, incorrect: 1, unavailable: 0, unscored: 2 },
    { correct: 0, incorrect: 0, unavailable: 1, unscored: 2 },
  ]);
  expect(result.runs[1].failures).toEqual({ 'wrong metric value': 1 });
  expect(result.runs[1].interactions.changed).toBe(1);
  expect(passesStrict(compareRuns([questions], [reports]))).toBe(true);
  expect(passesStrict(compareRuns([questions], [failed]))).toBe(false);
});

test('the held panel has no automatic metric targets or per-turn disclosures', () => {
  const held = questionsFor(loadMatrix().filter(t => isHeld(t.id)));
  const result = compareRuns(held, [[]]);
  expect(result.turns).toBe(600);
  expect(result.runs[0].metricChecks).toEqual({ correct: 0, incorrect: 0, unavailable: 0, unscored: 600 });
  expect(result.runs[0]).not.toHaveProperty('details');
});
