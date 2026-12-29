import { readFileSync } from 'node:fs';
import { planMessageInstructions } from '../src/compiler-api';
import type { AnswerUiFollowUp, AnswerUiSemanticIntent } from '../src/settings';
import type { Plan } from './proposals.mts';
import { isHeld } from './matrix.mts';

type Label = Omit<AnswerUiSemanticIntent, 'constraints'> & {
  id: string; turn: number; constraints?: AnswerUiSemanticIntent['constraints'];
  followUps?: AnswerUiFollowUp[];
};
const labels: Label[] = ['semantic-labels', 'interaction-labels', 'capability-labels', 'continuity-labels'].flatMap(name =>
  JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'))
);
const expected = new Map(labels.map(label => [label.id + '.' + label.turn, label]));
if (expected.size !== labels.length) throw Error('Duplicate semantic label');
if (labels.some(label => isHeld(label.id))) throw Error('Only open conversations can have independent labels');

export function labeledSubjects(key: string) {
  const label = expected.get(key);
  if (!label) throw Error('Missing independent subject label');
  return label.subjects;
}

// The collector uses no deployment limit. Replaying the facts through the
// TypeScript host checks the Python group's membership and ordering.
function replay(intent: NonNullable<Plan['semantic']>, previousBlock = false) {
  const ids = { turnId: 'turn', invocationId: 'call' };
  if (Object.hasOwn(intent, 'followUp')) return planMessageInstructions({
    ...ids, previousMessage: 'reply', previousBlock,
    proposal: { version: 3, ...ids, previousMessage: 'reply', ...intent },
  });
  return planMessageInstructions({ ...ids, proposal: { version: 2, ...ids, ...intent } });
}

export function checkObservation(plan: Plan, previousBlock: boolean) {
  const facts = plan.semantic;
  if (plan.decision !== 'defer' || plan.source !== 'model' || plan.reason !== 'accepted' ||
      !facts || Object.keys(facts).length !== (Object.hasOwn(facts, 'followUp') ? 5 : 4))
    throw Error('Invalid observation');
  const result = replay(facts, previousBlock);
  if (!result.semantic || result.capabilities.length !== plan.capabilities.length ||
      result.capabilities.some((name, i) => name !== plan.capabilities[i]))
    throw Error('Observation or specialist groups disagree with the host');
}

export function semanticCounts() {
  return {
    observed: 0, withSpecialists: 0, passed: 0,
    labeled: 0, primaryGoal: 0, subjects: 0, interaction: 0, mappedGroups: 0,
    constraintsLabeled: 0, constraints: 0, inferredInteraction: {} as Record<string, Record<string, number>>,
    followUpsLabeled: 0, followUpsObserved: 0, followUpsMatched: 0,
    allLabelsMatch: 0, passedWithAllLabelsMatching: 0,
    handoffs: 0, changedGroups: 0,
  };
}

function same(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every(value => b.includes(value));
}

export function scoreObservation(
  counts: ReturnType<typeof semanticCounts>, key: string, first: Plan | undefined, final: Plan, passed: boolean
) {
  const facts = final.semantic;
  if (!facts) return;
  counts.observed++;
  if (passed) counts.passed++;
  if (final.capabilities.length) counts.withSpecialists++;
  if (first?.origin === 'planner' && first.semantic && final.origin === 'tool') {
    counts.handoffs++;
    if (!same(first.capabilities, final.capabilities)) counts.changedGroups++;
  }
  // Only the open panels have independent labels. Goals allow alternatives,
  // whereas the subjects are the expected set.
  const label = expected.get(key);
  if (!label) return;
  const target = replay({
    goals: label.goals, interaction: label.interaction, subjects: label.subjects, constraints: label.constraints ?? [],
  });
  if (!target.semantic) throw Error('Invalid semantic label');
  counts.labeled++;
  const inferred = counts.inferredInteraction[label.interaction] ??= {};
  inferred[facts.interaction] = (inferred[facts.interaction] ?? 0) + 1;
  const constraints = !label.constraints || same(label.constraints, facts.constraints);
  if (label.constraints) {
    counts.constraintsLabeled++;
    if (constraints) counts.constraints++;
  }
  // Keep coverage of the optional v3 field separate from the v2 comparison.
  if (label.followUps) {
    counts.followUpsLabeled++;
    if (facts.followUp) {
      counts.followUpsObserved++;
      if (label.followUps.includes(facts.followUp)) counts.followUpsMatched++;
    }
  }
  const goal = label.goals.includes(facts.goals[0]);
  const action = label.interaction === facts.interaction;
  const subjects = same(label.subjects, facts.subjects);
  if (goal) counts.primaryGoal++;
  if (action) counts.interaction++;
  if (subjects) counts.subjects++;
  if (goal && action && subjects && constraints) {
    counts.allLabelsMatch++;
    if (passed) counts.passedWithAllLabelsMatching++;
  }
  if (same(target.capabilities, final.capabilities)) counts.mappedGroups++;
}
