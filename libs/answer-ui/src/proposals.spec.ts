import { afterEach, expect, test, vi } from 'vitest';
import { answerUiLimits } from '@threadplane/content/messages';
import { describeAnswers } from '../eval/describe.mjs';
import * as matrix from '../eval/matrix.mjs';
import { scoreProposals, type Plan } from '../eval/proposals.mjs';
import { scoreObservation, semanticCounts } from '../eval/semantics.mjs';

afterEach(() => vi.restoreAllMocks());

const prose = 'Private reply.';
const block = '```answer-ui-v1\nfunction Answer() { return <metric label="Private" value={1} /> }\n```';
const mixed = prose + '\n\n' + block;
const propose = (decision: matrix.Ideal['format'], origin?: Plan['origin']): Plan =>
  ({ decision, origin, source: 'agent', reason: 'accepted', capabilities: [] });
const defer: Plan = { decision: 'defer', reason: 'no-proposal', source: 'model', capabilities: [] };
const observation: Plan = {
  ...defer, reason: 'accepted', origin: 'planner', capabilities: ['execution'],
  semantic: { goals: ['lookup'], subjects: ['code'], interaction: 'read', constraints: [] },
};

async function sample(rows: {
  target: matrix.Ideal['format']; text: string; plans: Plan[];
  interactive?: boolean; error?: string; question?: string;
}[]) {
  const thread: matrix.Thread = {
    id: 'synthetic-scenario-0', domain: 'math', area: '', register: '', persona: '', need: 'Private', primitives: [],
    turns: rows.map(({ target, interactive, question }, i) => ({
      say: question ?? 'Private question ' + i, dependsOn: [], intent: '',
      ideal: {
        format: target, interactions: interactive ? ['Private action'] : [], elements: [],
        why: '', layout: '', defaults: '', mustBeTrue: [],
      },
    })),
  };
  vi.spyOn(matrix, 'loadMatrix').mockReturnValue([thread]);
  const questions = matrix.questionsFor([thread]);
  const answers = [{
    ...questions[0], requestedModel: 'test', requestedEffort: 'medium', instructionDigest: 'a'.repeat(64),
    replies: rows.map(({ text, plans, error }, i) => ({
      text, plans, question: questions[0].turns[i], error, marks: [], ms: 1, rounds: plans.length || 1,
    })),
  }];
  const reports = await describeAnswers(answers);
  return { questions, answers, reports };
}

test('semantic evidence never counts as a format prediction, including a perfect answer', async () => {
  const run = await sample([
    { target: 'block', text: prose, plans: [observation, { ...observation, origin: 'tool' }] },
    { target: 'prose', text: prose, plans: [observation] },
  ]);
  const result = scoreProposals(run.questions, [run]);
  expect(result.total.coverage.semantic).toBe(2);
  expect(result.total.accuracy.compared + result.total.adherence.compared).toBe(0);
  expect(result.semantic).toMatchObject({ observed: 2, withSpecialists: 2, labeled: 0, passed: 1 });
  expect(result.golden.passedEveryRun).toBe(1);
});

test('checks the presentation mode on every call without crediting a conditional rule as a format proposal', async () => {
  const routed = { ...observation, ruleMode: 'direct' };
  const run = await sample([{ target: 'prose', text: prose, plans: [routed, routed] }]);
  const result = scoreProposals(run.questions, [run]);
  expect(result.ruleModes.direct).toEqual({ answered: 1, correctFormat: 1, passed: 1 });
  expect(result.total.accuracy.compared).toBe(0);
  run.answers[0].replies[0].plans[0] = { ...routed, ruleMode: 'view' };
  expect(() => scoreProposals(run.questions, [run])).toThrow(/mode/);
  run.answers[0].replies[0].plans[0] = observation;
  expect(() => scoreProposals(run.questions, [run])).toThrow(/mode/);
});

test.each([
  [block, 'worked'],
  [block.slice(0, -3), 'auto'],
  ['```answer-ui-v1\n  \n```', 'auto'],
])('checks follow-up guidance only against closed nonblank blocks (%s)', async (text, ruleMode) => {
  const run = await sample([
    { target: 'block', text, plans: [{ ...observation, ruleMode: 'direct' }] },
    { target: 'prose', question: 'Change it to 5', text: prose, plans: [{ ...observation, ruleMode }] },
  ]);
  expect(scoreProposals(run.questions, [run]).ruleModes[ruleMode].answered).toBe(1);
});

test('a placeholder alone counts as empty in both golden and presentation results', async () => {
  const run = await sample([
    { target: 'prose', text: '[interactive block 1]', plans: [{ ...observation, ruleMode: 'direct' }] },
  ]);
  const result = scoreProposals(run.questions, [run]);
  expect(result.golden.runs[0].coverage.empty).toBe(1);
  expect(result.ruleModes).toEqual({});
});

test('grades the final observation separately from whether the answer passed', () => {
  const counts = semanticCounts();
  const tool: Plan = {
    ...observation, origin: 'tool', capabilities: ['records'],
    semantic: { goals: ['lookup'], subjects: ['data'], interaction: 'read', constraints: [] },
  };
  scoreObservation(counts, 'switch-board.1', observation, observation, false);
  scoreObservation(counts, 'switch-board.1', observation, tool, true);
  expect(counts).toMatchObject({
    labeled: 2, primaryGoal: 2, interaction: 2, subjects: 1, mappedGroups: 1,
    passed: 1, allLabelsMatch: 1, passedWithAllLabelsMatching: 0, handoffs: 1, changedGroups: 1,
  });
});

test('separates a request to read from silence about interaction, and grades supplied constraints', () => {
  const counts = semanticCounts();
  for (const key of ['print-queue.2', 'print-queue.3']) scoreObservation(counts, key, observation, observation, true);
  expect(counts).toMatchObject({
    labeled: 2, constraintsLabeled: 2, constraints: 1, interaction: 1,
    inferredInteraction: { read: { read: 1 }, unspecified: { read: 1 } },
  });
});

test('rejects forged semantic observations or a mismatch with host group selection', async () => {
  for (const patch of [
    { capabilities: ['geometry'] }, { decision: 'prose', source: 'agent' }, { semantic: undefined },
    { reason: 'stale-proposal' }, { semantic: { ...observation.semantic, format: 'prose' } },
  ]) {
    const run = await sample([{ target: 'prose', text: prose, plans: [{ ...observation, ...patch } as Plan] }]);
    expect(() => scoreProposals(run.questions, [run])).toThrow();
  }
});

test('checks the prior reply before scoring a v3 observation and never infers client edits', async () => {
  const inspect: Plan = { ...observation, semantic: { ...observation.semantic!, followUp: 'inspect' } };
  for (const text of [prose, block.slice(0, -3), block]) {
    const run = await sample([
      { target: 'block', text, plans: [defer] },
      { target: 'prose', text: prose, plans: [inspect] },
    ]);
    const score = () => scoreProposals(run.questions, [run]);
    if (text !== block) expect(score).toThrow(/Observation/);
    else expect(score().semantic.observed).toBe(1);
    Object.assign(run.answers[0].replies[1].plans[0], { rendered: { controls: ['number'], changed: true } });
    expect(score).toThrow(/rendered/);
    Reflect.deleteProperty(inspect, 'rendered');
  }
});

test('reports follow-up coverage and accepts independently labeled alternatives', () => {
  const counts = semanticCounts();
  for (const followUp of [undefined, 'modify', 'explain', 'replace'] as const) {
    const plan = { ...observation, semantic: { ...observation.semantic!, followUp } };
    scoreObservation(counts, 'grove-05.2', observation, plan, false);
  }
  expect(counts).toMatchObject({ followUpsLabeled: 4, followUpsObserved: 3, followUpsMatched: 2 });
});

test('only the last invocation proposes the reply, separating a selection miss from a generation failure', async () => {
  const run = await sample([
    { target: 'block', text: block, plans: [propose('prose', 'planner'), propose('block', 'tool')] },
    { target: 'prose+block', text: prose, plans: [propose('prose', 'planner')], interactive: true },
    { target: 'prose+block', text: mixed, plans: [propose('prose+block', 'planner')], interactive: true },
    { target: 'prose+block', text: block, plans: [propose('block', 'tool')], interactive: true },
    { target: 'prose', text: mixed, plans: [propose('block')] },
    { target: 'prose', text: prose, plans: [propose('block')] },
    { target: 'prose', text: block, plans: [propose('prose')] },
  ]);
  const { golden, total, bySource } = scoreProposals(run.questions, [run]);
  expect(golden.passedEveryRun).toBe(2);
  expect(total.turns).toBe(7);
  expect(total.accuracy).toEqual({ compared: 7, correct: 3 });
  expect(total.adherence).toEqual({ compared: 7, followed: 4 });
  expect(total.outcomes).toMatchObject({ correct: 1, rescued: 1, selectionOnly: 1, generationOnly: 2, both: 2 });
  expect(bySource.tool).toMatchObject({ turns: 2, outcomes: { correct: 1, both: 1 } });
  expect(bySource.planner).toMatchObject({ turns: 2, outcomes: { selectionOnly: 1, generationOnly: 1 } });
  expect(bySource.agent).toMatchObject({ turns: 3, adherence: { followed: 0 } });
});

test('deferred and absent proposals have no inferred prediction, even after a tool round', async () => {
  const run = await sample([
    { target: 'block', text: prose, plans: [propose('block'), { ...defer, origin: 'tool', reason: 'Private' }] },
    { target: 'prose', text: prose, plans: [defer] },
  ]);
  const { total, bySource, golden } = scoreProposals(run.questions, [run, run]);
  expect(total).toMatchObject({
    turns: 4, coverage: { accepted: 0, deferred: 2, noProposal: 2 },
    accuracy: { compared: 0 }, adherence: { compared: 0 }, outcomes: { abstained: 2, noProposal: 2 },
  });
  expect(bySource.tool?.turns).toBe(2);
  expect(bySource.model?.turns).toBe(2);
  expect(bySource.agent).toBeUndefined();
  expect(golden).toMatchObject({ turns: 2, passedEveryRun: 1 });
  expect(JSON.stringify({ total, bySource, golden })).not.toMatch(/Private|synthetic-scenario/);
  const rules = await sample([{ target: 'prose', text: prose, plans: [] }]);
  expect(scoreProposals(rules.questions, [rules]).bySource.none?.outcomes.noProposal).toBe(1);
});

test('missing, failed, oversized and empty answers never count toward adherence', async () => {
  const run = await sample([
    { target: 'prose', text: prose, plans: [propose('prose')], interactive: true },
    { target: 'block', text: ' ', plans: [propose('prose')] },
    { target: 'prose', text: 'X'.repeat(answerUiLimits().messageUnits + 1), plans: [propose('prose')] },
    { target: 'prose', text: prose, plans: [propose('prose')], error: 'Private error' },
    { target: 'prose', text: prose, plans: [propose('prose')] },
  ]);
  run.answers[0].replies.pop();
  run.reports.pop();
  const result = scoreProposals(run.questions, [run]);
  expect(result.golden.runs[0].coverage).toEqual({ answered: 1, errors: 1, missing: 1, rejected: 1, empty: 1 });
  expect(result.total).toMatchObject({
    turns: 5, coverage: { accepted: 4, unavailable: 1 },
    accuracy: { compared: 4, correct: 3 }, adherence: { compared: 1, followed: 1 },
    outcomes: { unavailable: 4, conflictingTarget: 1 },
  });
  expect(JSON.stringify(result)).not.toMatch(/Private|synthetic-scenario/);
  expect(scoreProposals(run.questions, [{ answers: [], reports: [] }]).total.outcomes.unavailable).toBe(5);
});

test('a failed last invocation cannot borrow an earlier plan, even if the tool round had one', async () => {
  const run = await sample([
    { target: 'prose', text: '', plans: [propose('prose', 'planner')], error: 'Private error' },
  ]);
  run.answers[0].replies[0].rounds = 2;
  const { total, bySource } = scoreProposals(run.questions, [run]);
  expect(total).toMatchObject({ coverage: { unavailable: 1 }, accuracy: { compared: 0 } });
  expect(bySource.planner).toBeUndefined();
});

test('an explicit abstention differs from an absent plan and a tool call cannot stand in for a reply', async () => {
  const run = await sample([
    { target: 'prose', text: prose, plans: [{ ...defer, origin: 'planner' }] },
    { target: 'block', text: '', plans: [propose('block', 'planner')], error: 'tool requested' },
  ]);
  const { total } = scoreProposals(run.questions, [run]);
  expect(total).toMatchObject({
    coverage: { accepted: 0, deferred: 1, unavailable: 1 },
    outcomes: { abstained: 1, unavailable: 1 }, accuracy: { compared: 0 },
  });
});

test('compares the first planner choice with the last tool choice, without double counting tool rounds', async () => {
  const from = (format: matrix.Ideal['format']) => propose(format, 'planner');
  const to = (format: matrix.Ideal['format']) => propose(format, 'tool');
  const run = await sample([
    { target: 'block', text: block, plans: [from('prose'), to('block')] },
    { target: 'prose', text: block, plans: [from('prose'), to('block')] },
    { target: 'prose', text: block, plans: [from('block'), to('prose'), to('block')] },
    { target: 'block', text: block, plans: [from('block'), to('block')] },
    { target: 'prose+block', text: block, plans: [from('prose'), to('block')] },
    { target: 'prose+block', text: mixed, plans: [from('prose'), defer] },
    { target: 'prose+block', text: mixed, plans: [defer, to('prose+block')] },
  ]);
  const { handoff } = scoreProposals(run.questions, [run]);
  expect(handoff).toEqual({
    compared: 5, repeatedCorrect: 1, repeatedWrong: 1, corrected: 1, regressed: 1, changedWrong: 1,
  });
});

test('the question export, raw generation and description must identify the same replies', async () => {
  const run = await sample([
    { target: 'block', text: block, plans: [propose('block', 'tool')] },
    { target: 'prose', text: prose, plans: [propose('prose')] },
  ]);
  run.reports.reverse();
  expect(scoreProposals(run.questions, [run]).total.outcomes.correct).toBe(2);
  const other = structuredClone(run);
  other.answers[0].requestedEffort = 'high';
  expect(() => scoreProposals(run.questions, [run, other])).toThrow(/effort/);
  for (const change of [
    (r: typeof run) => r.answers.push(r.answers[0]),
    (r: typeof run) => r.reports.pop(),
    (r: typeof run) => r.answers[0].replies.pop(),
    (r: typeof run) => r.answers[0].turns.reverse(),
    (r: typeof run) => r.answers[0].replies.reverse(),
    (r: typeof run) => r.answers[0].instructionDigest = 'b'.repeat(64),
    (r: typeof run) => r.reports[0].ms++,
    (r: typeof run) => r.reports[0].error = 'Private error',
    (r: typeof run) => r.reports[0].prose = 'Different',
    (r: typeof run) => r.reports[1].blocks[0].source = 'Different',
    (r: typeof run) => r.answers[0].replies[0].rounds++,
    (r: typeof run) => r.answers[0].replies[0].plans[0].reason = 'invalid-proposal',
    (r: typeof run) => Object.assign(r.answers[0].replies[0].plans[0], { origin: 'Private' }),
  ]) {
    const altered = structuredClone(run);
    change(altered);
    expect(() => scoreProposals(run.questions, [altered])).toThrow();
  }
});
