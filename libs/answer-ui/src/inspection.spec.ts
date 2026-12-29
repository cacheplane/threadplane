import { expect, test } from 'vitest';
import { capabilityCatalog, selectRule } from '../server/capabilities';
import {
  readCollection,
  delivered,
  readScores,
  inspectPolicies,
  usageSummary,
} from '../demo/inspection';

const question = 'Show the stack as I step through a function.';
const thread = {
  id: 'area',
  turns: [question],
  replies: [{ question, text: 'Here.', marks: [[50, 5]] }],
};

test('classifies actual delivery using the chat parser without running code', () => {
  const reply = readCollection([thread])[0].replies[0];
  const text = '```answer-ui-v1\nfunction Answer() { return <text>Hi</text> }\n```';
  expect(delivered(reply)).toBe('Prose');
  expect(delivered({ ...reply, text })).toBe('Block');
  expect(delivered({ ...reply, text: 'Hello\n\n' + text })).toBe('Prose and block');
});

test('rejects a mixed held and open import without naming its questions', () => {
  expect(() => readCollection([thread, { ...thread, id: 'servings' }])).toThrow(
    'aggregate'
  );
  expect(() => readCollection([thread, thread])).toThrow('duplicate');
  expect(() => readCollection([{ ...thread, turns: ['changed'] }])).toThrow(
    'Mismatched'
  );
  expect(() =>
    readCollection([
      { ...thread, replies: [{ ...thread.replies[0], marks: [[100, 6]] }] },
    ])
  ).toThrow('timing');
});

test('keeps planner fallback, tool failure and estimated reservations distinct', () => {
  const [reply] = readCollection([{
    ...thread,
    replies: [{
      ...thread.replies[0],
      plannerError: 'RateLimitError', error: 'tool requested', toolStop: 'limit', toolError: 'RuntimeError',
      rounds: 1, plans: [{ reason: 'accepted', decision: 'block' }],
      usage: { calls: 2, inputTokens: 21, outputTokens: 100, costMicros: 310, estimated: true },
    }],
  }])[0].replies;
  expect(reply).toMatchObject({
    plannerError: 'RateLimitError', toolStop: 'limit', toolError: 'RuntimeError', final: undefined,
  });
  expect(usageSummary(reply)).toBe(
    '2 calls · ≈ 21 input tokens · ≈ 100 output tokens · ≈ $0.000310 · Includes reserved usage'
  );
  expect(usageSummary({ ...reply, estimated: false })).toBe(
    '2 calls · 21 input tokens · 100 output tokens · $0.000310'
  );
});

test('compares the correct final invocation with local rules and preserves captured evidence', () => {
  const plan = {
    reason: 'accepted',
    decision: 'block',
    capabilities: ['execution'],
  };
  const reply = (rounds: number) =>
    readCollection([
      {
        ...thread,
        replies: [
          {
            ...thread.replies[0],
            instructions: 'from file',
            plans: [plan],
            rounds,
            usage: { costMicros: 0, inputTokens: 14, outputTokens: 7 },
          },
        ],
      },
    ])[0].replies[0];
  expect(reply(1)).toMatchObject({
    instructions: 'from file',
    input: 14,
    output: 7,
    cost: 0,
  });
  const [, current] = inspectPolicies([question], reply(1));
  expect(current.decision).toBe('block');
  expect(current.groups).toEqual(['execution']);
  expect(current.instructions).not.toEqual('from file');
  expect(inspectPolicies([question], reply(2))[1].decision).toBe('defer');
});

test('reconstructs routed presentation only when the final plan used rules', () => {
  const semantic = {
    goals: ['understand'], subjects: ['code'], interaction: 'step', constraints: [],
  };
  const rule = selectRule([question]);
  expect(rule).toBeDefined();
  const compare = (ruleMode?: string) => {
    const plan = { reason: 'accepted', decision: 'defer', semantic, ruleMode };
    const [reply] = readCollection([{
      ...thread,
      replies: [{ ...thread.replies[0], rounds: 1, plans: [plan] }],
    }])[0].replies;
    return inspectPolicies([question], reply)[1];
  };
  const free = compare();
  const guided = compare(rule?.name);
  expect(guided.reason).toBe('accepted');
  expect(guided.groups).toEqual(free.groups);
  expect(free.instructions.endsWith(capabilityCatalog.agentIntent.guidance.defer)).toBe(true);
  expect(guided.instructions.endsWith('\n\n' + rule?.text)).toBe(true);
});

test('aggregate comparison uses labeled attempts, distinct turns and interaction attempts separately', () => {
  const run = {
    details: ['private'],
    interactions: { changed: 1, expected: 2 },
  };
  const golden = {
    turns: 3,
    passedEveryRun: 1,
    runs: [run, run],
    outcomes: {
      formatOnly: 1,
      generationOnly: 1,
      both: 0,
      unavailable: 0,
      conflictingTarget: 0,
    },
  };
  const summary = readScores({
    golden,
    semantic: { primaryGoal: 4, interaction: 3, mappedGroups: 5, labeled: 5 },
  });
  expect(summary.metrics).toContainEqual(
    expect.objectContaining({ count: 2, total: 4 })
  );
  expect(summary.metrics).toContainEqual(
    expect.objectContaining({ count: 4, total: 5 })
  );
  expect(JSON.stringify(summary)).not.toContain('private');
  expect(() => readScores({ ...golden, passedEveryRun: 4 })).toThrow(
    'Invalid score'
  );
});
