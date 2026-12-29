import { isDeepStrictEqual } from 'node:util';
import { capabilityCatalog } from '../server/capabilities';
import type { AnswerUiSemanticIntent } from '../src/settings';
import { describeAnswers, type ReplyReport } from './describe.mts';
import type { CollectionSettings, Question, Turn } from './generate.mts';
import { compareRuns, compareTurn, contentOf } from './golden.mts';
import { isHeld, loadMatrix, questionsFor, type MatrixTurn } from './matrix.mts';

export type FrozenReply = Turn & {
  subjects?: string[] | null;
  ruleMode?: string | null;
  previousBlock?: boolean | null;
  interaction: AnswerUiSemanticIntent['interaction'] | null;
  contextDigest: string;
  capabilities: string[];
};
export type Saved = Question & CollectionSettings & { diagnostic: string; repeat: number; replies: FrozenReply[] };

const known = new Set<string>(capabilityCatalog.groups.map(group => group.name));
const digest = (value: string) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const filled = (value: string) => typeof value === 'string' && !!value.trim();

function checkReply(r: FrozenReply, question: string, first?: FrozenReply) {
  if (r.question !== question || typeof r.text !== 'string' || !Number.isFinite(r.ms) || r.ms < 0 ||
      (r.error !== undefined && !filled(r.error)) || !digest(r.contextDigest) ||
      !Array.isArray(r.capabilities) || r.capabilities.some(name => !known.has(name)) ||
      new Set(r.capabilities).size !== r.capabilities.length ||
      (r.interaction !== null && (!filled(r.interaction) || !Object.hasOwn(capabilityCatalog.semantic.interaction, r.interaction))) ||
      (r.error === 'no context' && (r.interaction !== null || r.capabilities.length > 0)))
    throw Error('Invalid frozen reply');
  if (first && (first.contextDigest !== r.contextDigest || first.interaction !== r.interaction ||
      !isDeepStrictEqual(first.subjects, r.subjects) || (first.error === 'no context') !== (r.error === 'no context')))
    throw Error('Expected identical context and observations across arms and repeats');
}

// Check the whole panel before replaying any blocks. A failed attempt has an
// explicit row, so a dropped question or run cannot improve the denominator.
export function validateFrozen<K extends string>(
  questions: Question[], pairs: Record<K, Saved[]>[], diagnostic: string, [a, b]: readonly [K, K],
  checkOffer: (key: string, reply: FrozenReply, arm: K, first?: FrozenReply) => void,
) {
  if (!pairs.length || !questions.length || questions.some(q => isHeld(q.id)) ||
      new Set(questions.map(q => q.id)).size !== questions.length)
    throw Error('Expected distinct open questions and at least one pair');
  const matrix = new Map(loadMatrix().map(t => [t.id, t]));
  const turns = questions.flatMap(q => {
    const thread = matrix.get(q.id);
    if (!thread || !isDeepStrictEqual(questionsFor([thread])[0], q)) throw Error('Unknown or changed question export');
    return thread.turns;
  });
  const first = pairs[0][a][0];
  if (!first || !filled(first.requestedModel) || !filled(first.requestedEffort) ||
      first.instructionDigest === pairs[0][b][0]?.instructionDigest)
    throw Error('Expected a common model and effort and distinct arm snapshots');
  const evidence: FrozenReply[] = [];
  function order(run: Saved[], arm: K, repeat: number) {
    const byId = new Map(run.map(thread => [thread.id, thread]));
    if (run.length !== questions.length || byId.size !== run.length) throw Error('Incomplete or duplicate threads');
    let at = 0;
    return questions.map(q => {
      const thread = byId.get(q.id);
      if (thread?.repeat !== repeat) throw Error('Expected distinct, consecutive matching repeat numbers');
      if (!thread || thread.domain !== q.domain || thread.need !== q.need || !isDeepStrictEqual(thread.turns, q.turns) ||
          !Array.isArray(thread.replies) || thread.replies.length !== q.turns.length ||
          thread.diagnostic !== diagnostic + '-' + arm || !digest(thread.instructionDigest) ||
          thread.instructionDigest !== pairs[0][arm][0].instructionDigest ||
          thread.requestedModel !== first.requestedModel || thread.requestedEffort !== first.requestedEffort)
        throw Error('Mismatched thread, arm, instruction snapshot, model or effort');
      for (const [i, reply] of thread.replies.entries()) {
        checkReply(reply, q.turns[i], evidence[at]);
        checkOffer(q.id + '.' + (i + 1), reply, arm, evidence[at]);
        evidence[at] ??= reply;
        at++;
      }
      // Golden's open replay mode suppresses thread and history metrics.
      return { ...thread, diagnostic: 'replay' };
    });
  }
  const runs = pairs.map((p, index) => ({
    first: order(p[a], a, index + 1), second: order(p[b], b, index + 1),
  }));
  // The collector includes the thread and turn number even for absent contexts.
  if (new Set(evidence.map(r => r.contextDigest)).size !== evidence.length)
    throw Error('A frozen context was reused for different turns');
  return { turns, evidence, runs };
}

export function score(turn: MatrixTurn, report: ReplyReport) {
  const { failures } = compareTurn(turn, report);
  const format = report.error || report.messageFailure || failures.includes('empty reply')
    ? undefined : contentOf(report).format;
  return { passed: failures.length === 0, format };
}

export async function arm(questions: Question[], attempts: Saved[][]) {
  const reports: ReplyReport[][] = [];
  for (const run of attempts) reports.push(await describeAnswers(run));
  const { passedEveryRun, formatConsistency, outcomes, runs } = compareRuns(questions, reports);
  const unavailable = { total: 0, noContext: 0, toolRequested: 0 };
  for (const { coverage } of runs)
    unavailable.total += coverage.errors + coverage.rejected + coverage.empty;
  for (const run of reports) for (const reply of run) {
    if (reply.error === 'no context') unavailable.noContext++;
    if (reply.error === 'tool requested') unavailable.toolRequested++;
  }
  // Only fixed aggregate categories leave the scorer, even on the open panel.
  const summary = {
    passedEveryRun, formatConsistency, outcomes, unavailable,
    runs: runs.map(({ passed, coverage, formatMisses, interactions }) =>
      ({ passed, coverage, formatMisses, interactions })),
  };
  return { reports, summary };
}
