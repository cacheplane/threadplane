import { afterEach, expect, test, vi } from 'vitest';
import * as matrix from '../eval/matrix.mjs';
import { scorePresentation, type PresentationPair } from '../eval/presentation.mjs';

afterEach(() => vi.restoreAllMocks());

const prose = 'Private answer.';
const block = '```answer-ui-v1\nfunction Answer() { return <metric label="Private" value={2} /> }\n```';
const mixed = prose + '\n\n' + block;

function panel() {
  const prompts = ['Please send just the widget.', 'Make it 16 instead.', 'Just the number.', 'How does it work?'];
  const formats = ['block', 'block', 'prose', 'prose+block'] as const;
  const thread: matrix.Thread = {
    id: 'synthetic-scenario-1', domain: 'math', area: '', need: 'Private', persona: '', register: '', primitives: [],
    turns: prompts.map((say, i) => ({
      say, dependsOn: [], intent: '',
      ideal: {
        format: formats[i], interactions: [], elements: [], why: '', layout: '', defaults: '', mustBeTrue: [],
      },
    })),
  };
  vi.spyOn(matrix, 'loadMatrix').mockReturnValue([thread]);
  const questions = matrix.questionsFor([thread]);
  function arm(name: keyof PresentationPair, repeat: number): PresentationPair['free'] {
    const free = name === 'free';
    const answers = free ? [block, block, repeat === 1 ? mixed : block, prose] : [block, mixed, prose, mixed];
    return [{
      ...questions[0], requestedModel: 'sample', requestedEffort: 'medium', repeat,
      diagnostic: 'presentation-' + name, instructionDigest: (free ? 'a' : 'b').repeat(64),
      replies: prompts.map((question, i) => ({
        question, text: answers[i], marks: [], ms: 1, contextDigest: String(i).repeat(64),
        capabilities: ['records'], interaction: 'adjust', previousBlock: i === 1 || i === 2,
        ruleMode: ['view', 'view', 'plain', 'worked'][i],
      })),
    }];
  }
  const pairs = [1, 2].map(repeat => ({ free: arm('free', repeat), routed: arm('routed', repeat) }));
  return { questions, pairs };
}

test('scores the delivered format against each target while grouping by the actual rule', async () => {
  const { questions, pairs } = panel();
  const result = await scorePresentation(questions, pairs);
  expect(result.free.passedEveryRun).toBe(2);
  expect(result.routed.passedEveryRun).toBe(3);
  expect(result.total).toMatchObject({
    turns: 4, attempts: 8, unavailable: 0, formatChanged: 6,
    passedEveryRun: { both: 1, freeOnly: 1, routedOnly: 2, neither: 0 },
    correctFormat: { both: 2, freeOnly: 2, routedOnly: 4, neither: 0 },
    repeatedOmissions: { free: 1, routed: 0 }, repeatedUnwanted: { free: 1, routed: 0 },
  });
  expect(result.byMode.view).toMatchObject({ turns: 2, formatChanged: 2 });
  expect(result.byMode.plain.repeatedUnwanted.free).toBe(1);
  expect(result.byFormat['prose+block'].repeatedOmissions.free).toBe(1);
  expect(JSON.stringify(result)).not.toMatch(/Private|synthetic|Digest|details/);
});

test('unavailable samples count against strict passes but do not reveal a format choice', async () => {
  const { questions, pairs } = panel();
  Object.assign(pairs[0].free[0].replies[2], { error: 'tool requested', text: '' });
  for (const pair of pairs) for (const run of [pair.free, pair.routed])
    Object.assign(run[0].replies[3], {
      error: 'no context', text: '', ruleMode: null, previousBlock: null, capabilities: [], interaction: null,
    });
  const result = await scorePresentation(questions, pairs);
  expect(result.total.unavailable).toBe(3);
  expect(result.byMode.noContext.passedEveryRun.neither).toBe(1);
  expect(result.byMode.plain.correctFormat.routedOnly).toBe(1);
  expect(result.total.repeatedUnwanted.free).toBe(0);
  expect(result.free.unavailable).toEqual({ total: 3, noContext: 2, toolRequested: 1 });
  pairs[1].routed[0].replies[3].text = prose;
  await expect(scorePresentation(questions, pairs)).rejects.toThrow(/context/);
});

test('rejects changing inputs and recomputes the mode even when both sides claim the same one', async () => {
  const { questions, pairs } = panel();
  for (const change of [
    { capabilities: ['execution'] }, { previousBlock: false }, { ruleMode: 'direct' }, { interaction: 'read' },
  ]) {
    const corrupt = structuredClone(pairs);
    Object.assign(corrupt[1].routed[0].replies[1], change);
    await expect(scorePresentation(questions, corrupt)).rejects.toThrow();
  }
  for (const change of [{ previousBlock: false }, { ruleMode: 'worked' }, { previousBlock: null, ruleMode: null }]) {
    const corrupt = structuredClone(pairs);
    for (const pair of corrupt) for (const run of [pair.free, pair.routed]) Object.assign(run[0].replies[1], change);
    await expect(scorePresentation(questions, corrupt)).rejects.toThrow();
  }
  await expect(scorePresentation(questions, [pairs[0], pairs[0]])).rejects.toThrow(/repeat/);
  await expect(scorePresentation([{ ...questions[0], id: 'synthetic-scenario-0' }], pairs)).rejects.toThrow(/open/);
});
