import { assert, expect, test } from 'vitest';
import { scoreGroups, type GroupPair } from '../eval/groups.mjs';
import { isHeld, loadMatrix, questionsFor } from '../eval/matrix.mjs';

const thread = loadMatrix().find(t => t.id === 'fraction-quilt');
assert.isDefined(thread);
const questions = questionsFor([thread]);
const block = [
  '```answer-ui-v1', 'function Answer() {',
  '  return <distribution kind="histogram" label="Counts" values={[5,10,10,20]} width={5} />',
  '}', '```',
].join('\n');

function pair(repeat = 1): GroupPair {
  function arm(labeled: boolean): GroupPair['inferred'] {
    return [{
      ...questions[0], diagnostic: labeled ? 'groups-labeled' : 'groups-inferred',
      requestedModel: 'sample', requestedEffort: 'medium', repeat,
      instructionDigest: (labeled ? 'a' : 'b').repeat(64),
      replies: questions[0].turns.map((question, i) => ({
        question, text: i === 0 && labeled ? block : i === 2 ? '5' : 'A comparison.', ms: 5, marks: [],
        contextDigest: String(i).repeat(64), interaction: 'adjust',
        subjects: [['data'], ['general'], ['time']][i],
        capabilities: labeled ? ['quantities'] : [['records'], [], ['quantities']][i],
      })),
    }];
  }
  return { inferred: arm(false), labeled: arm(true) };
}

test('compares group sets, separates format from interaction and counts unoffered specialists', async () => {
  const report = await scoreGroups(questions, [pair(), pair(2)]);
  expect(report.total.turns).toBe(3);
  expect(report.byChange.same.turns).toBe(1); // time and quantities map to the same group
  expect(report.byChange.added.turns).toBe(1);
  expect(report.byChange.swapped.turns).toBe(1);
  expect(report.changedExamples.attempts).toBe(4);
  expect(report.changedExamples.correctFormat.labeledOnly).toBe(2);
  expect(report.changedExamples.passedEveryRun.neither).toBe(2);
  expect(report.changedExamples.labeled).toMatchObject({ usedOutsideOffer: 2, usedAdded: 0 });
  expect(report.total.formatChanged).toBe(2);
  expect(JSON.stringify(report)).not.toContain(thread.id);
});

test('distinguishes no context, missing inference and an interrupted replay', async () => {
  const data = pair();
  for (const arm of [data.inferred, data.labeled]) {
    const [first, second] = arm[0].replies;
    Object.assign(first, { error: 'no context', interaction: null, subjects: null, capabilities: [], text: '' });
    Object.assign(second, { interaction: null, subjects: null });
  }
  Object.assign(data.inferred[0].replies[1], { error: 'tool requested', text: '' });
  const report = await scoreGroups(questions, [data]);
  expect(report.total.unavailable).toBe(2);
  expect(report.byChange.noContext.turns).toBe(1);
  expect(report.byChange.added.turns).toBe(1);
  expect(report.total.formatChanged).toBe(0);
  expect(report.total.passedEveryRun.neither).toBe(2);
});

test('checks offered sections against both the original inference and the independent labels', async () => {
  for (const corrupt of [
    (p: GroupPair) => p.labeled[0].replies[1].capabilities = [],
    (p: GroupPair) => p.inferred[0].replies[0].capabilities = ['quantities'],
    (p: GroupPair) => p.labeled[0].replies[0].subjects = ['time'],
    (p: GroupPair) => p.labeled[0].replies[0].interaction = 'read',
    (p: GroupPair) => p.inferred[0].diagnostic = 'interaction-kept',
    (p: GroupPair) => p.inferred[0].repeat = 2,
  ]) {
    const data = pair();
    corrupt(data);
    await expect(scoreGroups(questions, [data])).rejects.toThrow();
  }
  const held = loadMatrix().find(t => isHeld(t.id));
  assert.isDefined(held);
  await expect(scoreGroups(questionsFor([held]), [pair()])).rejects.toThrow(/open/);
});
