import { afterEach, expect, test, vi } from 'vitest';
import { scoreInteraction, type InteractionPair } from '../eval/interaction.mjs';
import * as matrix from '../eval/matrix.mjs';

afterEach(() => vi.restoreAllMocks());

const prose = 'Private answer.';
const block = '```answer-ui-v1\nfunction Answer() { return <metric label="Private" value={2} /> }\n```';
const mixed = prose + '\n\n' + block;
type Reply = InteractionPair['kept'][number]['replies'][number];

function panel(rows: {
  format: matrix.Ideal['format']; interaction: Reply['interaction'];
  kept: string; omitted: string; interactive?: boolean;
}[], id = 'synthetic-scenario-1') {
  const thread: matrix.Thread = {
    id, domain: 'math', area: '', need: 'Private', persona: '', register: '', primitives: [],
    turns: rows.map(({ format, interactive }, i) => ({
      say: 'Private prompt ' + i, dependsOn: [], intent: '',
      ideal: {
        format, interactions: interactive ? ['Private action'] : [], elements: [{ kind: 'Private', purpose: '' }],
        why: '', layout: '', defaults: '', mustBeTrue: [],
      },
    })),
  };
  vi.spyOn(matrix, 'loadMatrix').mockReturnValue([thread]);
  const questions = matrix.questionsFor([thread]);
  function arm(name: keyof InteractionPair): InteractionPair['kept'] {
    return [{
      ...questions[0], requestedModel: 'gpt-6.2-sol', requestedEffort: 'medium',
      diagnostic: 'interaction-' + name, repeat: 1, instructionDigest: (name === 'kept' ? 'a' : 'b').repeat(64),
      replies: rows.map((row, i) => ({
        question: thread.turns[i].say, text: row[name], marks: [], ms: 1,
        interaction: row.interaction, capabilities: row.interaction ? ['records'] : [],
        contextDigest: i.toString(16).padStart(64, '0'),
      })),
    }];
  }
  return { thread, questions, pair: { kept: arm('kept'), omitted: arm('omitted') } };
}

test('scores frozen turns once across repeats and each attempt in its own interaction and target buckets', async () => {
  const { questions, pair } = panel([
    { format: 'prose', interaction: 'read', kept: prose, omitted: block },
    { format: 'prose+block', interaction: 'adjust', kept: mixed, omitted: prose },
    { format: 'block', interaction: 'inspect', kept: block, omitted: block, interactive: true },
    { format: 'block', interaction: 'unspecified', kept: block, omitted: block },
    { format: 'prose', interaction: null, kept: mixed, omitted: prose },
  ]);
  const repeat = structuredClone(pair);
  repeat.kept[0].repeat = repeat.omitted[0].repeat = 2;
  repeat.kept[0].replies[1].text = prose;
  repeat.omitted[0].replies[1].text = mixed;
  const result = await scoreInteraction(questions, [pair, repeat]);
  expect(result.turns).toBe(5);
  expect(result.kept).toMatchObject({
    passedEveryRun: 2, formatConsistency: { correct: 3, varied: 1 }, outcomes: { generationOnly: 1 },
  });
  expect(result.omitted).toMatchObject({ passedEveryRun: 2, formatConsistency: { correct: 3, varied: 1 } });
  expect(result.paired.passedEveryRun).toEqual({ both: 1, keptOnly: 1, omittedOnly: 1, neither: 2 });
  expect(result.attempts.total).toMatchObject({
    pairs: 10, passed: { both: 2, keptOnly: 3, omittedOnly: 3, neither: 2 },
    correctFormat: { both: 4, keptOnly: 3, omittedOnly: 3, neither: 0 }, formatChanged: 6,
  });
  expect(result.attempts.byInteraction).toMatchObject({
    read: { pairs: 2, passed: { keptOnly: 2 } },
    active: { pairs: 4, passed: { keptOnly: 1, omittedOnly: 1, neither: 2 } },
    unspecified: { pairs: 2, passed: { both: 2 } },
    none: { pairs: 2, passed: { omittedOnly: 2 } },
  });
  expect(result.attempts.byExpectedFormat).toMatchObject({
    prose: { pairs: 4 }, 'prose+block': { pairs: 2 }, block: { pairs: 4 },
  });
  expect(JSON.stringify(result)).not.toMatch(/Private|synthetic|details|threads|formatHistory|Digest/);
});

test('keeps failures and missing contexts in the denominator without giving a format win for an absent reply', async () => {
  const { questions, pair } = panel([
    { format: 'prose', interaction: null, kept: '', omitted: '' },
    { format: 'prose', interaction: 'step', kept: prose, omitted: prose },
    { format: 'prose', interaction: 'choose', kept: '  ', omitted: prose },
    { format: 'block', interaction: 'read', kept: block, omitted: '' },
  ]);
  for (const run of [pair.kept, pair.omitted]) run[0].replies[0].error = 'no context';
  pair.kept[0].replies[1].error = 'Private provider error';
  pair.omitted[0].replies[3].error = 'tool requested';
  const result = await scoreInteraction(questions, [pair]);
  expect(result.kept.unavailable).toEqual({ total: 3, noContext: 1, toolRequested: 0 });
  expect(result.omitted.unavailable).toEqual({ total: 2, noContext: 1, toolRequested: 1 });
  expect(result.attempts.total).toMatchObject({
    pairs: 4, unavailable: 4, formatChanged: 0, passed: { neither: 1, omittedOnly: 2, keptOnly: 1 },
    correctFormat: { both: 0, keptOnly: 0, omittedOnly: 0, neither: 0 },
  });
  expect(JSON.stringify(result)).not.toMatch(/Private|synthetic/);
});

test('pairs by thread and turn even if the two arms arrive in different orders', async () => {
  const a = panel([{ format: 'prose', interaction: 'read', kept: prose, omitted: block }]);
  const b = panel([{ format: 'block', interaction: 'inspect', kept: block, omitted: block }], 'synthetic-scenario-2');
  vi.spyOn(matrix, 'loadMatrix').mockReturnValue([a.thread, b.thread]);
  const questions = [...a.questions, ...b.questions];
  const pair = { kept: [...a.pair.kept, ...b.pair.kept], omitted: [...b.pair.omitted, ...a.pair.omitted] };
  await expect(scoreInteraction(questions, [pair])).rejects.toThrow(/reused/);
  for (const run of [b.pair.kept, b.pair.omitted]) run[0].replies[0].contextDigest = 'c'.repeat(64);
  const result = await scoreInteraction(questions, [pair]);
  expect(result.paired.passedEveryRun).toEqual({ both: 1, keptOnly: 1, omittedOnly: 0, neither: 0 });
});

test('rejects held questions and inconsistent or incomplete evidence before describing replies', async () => {
  const row = { format: 'prose', interaction: 'read', kept: prose, omitted: prose } as const;
  const held = panel([row], 'synthetic-scenario-0');
  expect(matrix.isHeld(held.questions[0].id)).toBe(true);
  await expect(scoreInteraction(held.questions, [held.pair])).rejects.toThrow(/open/);
  const { questions, pair } = panel([row]);
  await expect(scoreInteraction(questions, [])).rejects.toThrow();
  await expect(scoreInteraction(questions, [pair, pair])).rejects.toThrow(/repeat/);
  await expect(scoreInteraction([...questions, ...questions], [pair])).rejects.toThrow();
  for (const change of [
    (r: InteractionPair) => r.kept.push(r.kept[0]),
    (r: InteractionPair) => r.kept.pop(),
    (r: InteractionPair) => r.omitted[0].replies.pop(),
    (r: InteractionPair) => r.kept[0].diagnostic = 'interaction-omitted',
    (r: InteractionPair) => r.omitted[0].repeat = 1,
    (r: InteractionPair) => r.kept[0].instructionDigest = r.omitted[0].instructionDigest,
    (r: InteractionPair) => r.omitted[0].instructionDigest = 'c'.repeat(64),
    (r: InteractionPair) => r.kept[0].requestedModel = 'other',
    (r: InteractionPair) => r.omitted[0].requestedEffort = 'high',
    (r: InteractionPair) => r.kept[0].turns[0] = 'Private change',
    (r: InteractionPair) => r.kept[0].replies[0].question = 'Private change',
    (r: InteractionPair) => r.omitted[0].replies[0].capabilities = [],
    (r: InteractionPair) => r.omitted[0].replies[0].interaction = 'choose',
    (r: InteractionPair) => r.omitted[0].replies[0].contextDigest = 'd'.repeat(64),
    (r: InteractionPair) => r.kept[0].replies[0].contextDigest = r.omitted[0].replies[0].contextDigest = 'e'.repeat(64),
  ]) {
    const repeat = structuredClone(pair);
    repeat.kept[0].repeat = repeat.omitted[0].repeat = 2;
    change(repeat);
    await expect(scoreInteraction(questions, [pair, repeat])).rejects.toThrow();
  }
  for (const invalid of [
    { contextDigest: 'Private' }, { interaction: 'Private' }, { capabilities: ['Private'] },
    { capabilities: ['records', 'records'] }, { error: 'no context' },
  ]) {
    const changed = structuredClone(pair);
    for (const run of [changed.kept, changed.omitted]) Object.assign(run[0].replies[0], invalid);
    await expect(scoreInteraction(questions, [changed])).rejects.toThrow();
  }
});
