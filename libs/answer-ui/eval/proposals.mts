/**
 * Score the final invocation of each answer from scripts/answer_ui_eval.py.
 *   node --import tsx eval/proposals.mts questions.json answers.json described.json [answers2.json described2.json ...]
 */
import { readFileSync } from 'node:fs';
import { answerUiLimits } from '@threadplane/content/messages';
import { capabilityCatalog } from '../server/capabilities';
import { presentationRule } from './diagnose';
import type { ReplyReport } from './describe.mts';
import type { Answer, Question, Turn } from './generate.mts';
import { compareRuns, compareTurn, contentOf } from './golden.mts';
import { loadMatrix, type MatrixTurn } from './matrix.mts';
import { readReply } from './reply';
import { checkObservation, scoreObservation, semanticCounts } from './semantics.mts';
import type { AnswerUiInstructionPlan } from '../src/settings';

export type Plan = Pick<AnswerUiInstructionPlan, 'source' | 'decision' | 'semantic'> & {
  reason: string;
  capabilities: string[];
  ruleMode?: string;
  origin?: 'planner' | 'tool';
};
type SavedReply = Turn & { plans: Plan[]; rounds: number; plannerError?: string };
type Run = { answers: (Omit<Answer, 'replies'> & { replies: SavedReply[] })[]; reports: ReplyReport[] };
type Source = NonNullable<Plan['origin']> | Plan['source'] | 'none' | 'unavailable';

function finalPlan({ plans, rounds, error }: SavedReply, previousBlock: boolean): Plan | undefined {
  if (!Number.isInteger(rounds) || rounds < 1 || !Array.isArray(plans) ||
      plans.length > rounds || (!error && plans.length && plans.length !== rounds))
    throw Error('Expected one plan per invocation or an empty rules trace');
  for (const plan of plans) {
    if ((plan.origin !== undefined && plan.origin !== 'planner' && plan.origin !== 'tool') ||
        !Array.isArray(plan.capabilities) || plan.capabilities.some(name => typeof name !== 'string') ||
        typeof plan.reason !== 'string' || !plan.reason ||
        (plan.decision === 'defer'
          ? plan.source !== 'model' || (plan.reason === 'accepted' && !plan.semantic)
          : plan.source !== 'agent' || plan.reason !== 'accepted' ||
            !['prose', 'block', 'prose+block'].includes(plan.decision)))
      throw Error('Invalid instruction plan');
    // The collector has no browser. A saved trace cannot establish control edits.
    if ('rendered' in plan) throw Error('Unexpected rendered controls in a model-only collection');
    if (plan.semantic !== undefined) checkObservation(plan, previousBlock);
  }
  // If the final call failed before recording a plan, never credit the
  // preceding tool invocation with selecting the answer.
  return error === 'tool requested' ? undefined : plans[rounds - 1];
}

// Repeated runs share questions and a policy digest. Check the actual prose
// and block sources as well, without evaluating any saved code.
function checkReply(raw: SavedReply, report: ReplyReport): boolean {
  if (typeof raw.text === 'string' && raw.ms === report.ms && raw.error === report.error &&
      raw.question === report.question && report.diagnostic === undefined) {
    if (raw.text.length > answerUiLimits().messageUnits) {
      if (report.messageFailure === 'message too large') return false;
    } else if (!report.messageFailure) {
      const message = readReply(raw.text, report.id);
      const blocks = message.parts.filter(p => p.type === 'answer-ui');
      if (message.copyText === report.prose && blocks.length === report.blocks.length &&
          blocks.every((b, i) => b.source === report.blocks[i].source)) {
        // The host only uses closed, nonblank fences as a follow-up hint.
        return !raw.error && blocks.some(b => b.reason !== 'unclosed' && b.source.trim());
      }
    }
  }
  throw Error('Description does not match the saved reply');
}

function counts() {
  return {
    turns: 0,
    coverage: { accepted: 0, semantic: 0, deferred: 0, noProposal: 0, unavailable: 0 },
    accuracy: { compared: 0, correct: 0 },
    adherence: { compared: 0, followed: 0 },
    outcomes: {
      correct: 0, rescued: 0, selectionOnly: 0, generationOnly: 0, both: 0,
      semantic: 0, abstained: 0, noProposal: 0, unavailable: 0, conflictingTarget: 0,
    },
  };
}

function score(
  turn: MatrixTurn, plan: Plan | undefined, report: ReplyReport | undefined,
  source: Source, ...buckets: ReturnType<typeof counts>[]
) {
  const { ideal } = turn;
  const { failures } = compareTurn(turn, report);
  const actual = report && !report.error && !report.messageFailure && !failures.includes('empty reply')
    ? contentOf(report).format : undefined;
  const coverage = source === 'unavailable' ? 'unavailable'
    : !plan || (plan.reason === 'no-proposal' && !plan.origin) ? 'noProposal'
    : plan.semantic ? 'semantic'
    : plan.decision === 'defer' ? 'deferred' : 'accepted';
  const correct = plan?.decision === ideal.format;
  const followed = plan?.decision === actual;
  function outcome() {
    if (!actual) return 'unavailable';
    if (coverage === 'noProposal') return 'noProposal';
    if (coverage === 'semantic') return 'semantic';
    if (coverage === 'deferred') return 'abstained';
    if (!failures.length) return correct ? 'correct' : 'rescued';
    if (ideal.format === 'prose' && ideal.interactions.length) return 'conflictingTarget';
    if (correct) return 'generationOnly';
    // A missing block alone also fails its interaction check. A different
    // wrong format or an independent execution failure implicates both.
    const independent = failures.some(f => f !== 'wrong format' &&
      (f !== 'no observed change' || actual !== 'prose'));
    return followed && !independent ? 'selectionOnly' : 'both';
  }
  const result = outcome();
  for (const bucket of buckets) {
    bucket.turns++;
    bucket.coverage[coverage]++;
    bucket.outcomes[result]++;
    if (coverage !== 'accepted') continue;
    // An accepted plan can be evaluated even if the answer never arrived.
    bucket.accuracy.compared++;
    if (correct) bucket.accuracy.correct++;
    if (!actual) continue;
    bucket.adherence.compared++;
    if (followed) bucket.adherence.followed++;
  }
  return { passed: !failures.length, actual };
}

/** Count attempts across runs while keeping golden's per-target denominators. */
export function scoreProposals(questions: Question[], runs: Run[]) {
  const golden = compareRuns(questions, runs.map(run => run.reports));
  for (const run of golden.runs) delete run.details;
  const matrix = new Map(loadMatrix().map(t => [t.id, t.turns]));
  const expected = new Map(questions.map(q => [q.id, q]));
  const [first] = runs.flatMap(run => run.answers);
  const total = counts();
  const semantic = semanticCounts();
  const routed = runs.some(run => run.answers.some(t => t.replies.some(r => r.plans.some(p => p.ruleMode !== undefined))));
  const ruleModes: Record<string, { answered: number; correctFormat: number; passed: number }> = {};
  const handoff = {
    compared: 0, repeatedCorrect: 0, repeatedWrong: 0, corrected: 0, regressed: 0, changedWrong: 0,
  };
  const collection = { plannerErrors: 0, stoppedAtTool: 0, noProposalAfterSearch: 0 };
  const bySource: Partial<Record<Source, ReturnType<typeof counts>>> = {};
  for (const { answers, reports } of runs) {
    const saved = new Map(answers.map(a => [a.id, a]));
    const described = new Map(reports.map(r => [r.id + '.' + r.turn, r]));
    if (saved.size !== answers.length) throw Error('Duplicate saved thread');
    for (const a of answers) {
      const q = expected.get(a.id);
      if (!q || q.domain !== a.domain || q.need !== a.need || a.diagnostic !== undefined ||
          q.turns.length !== a.turns.length || q.turns.some((s, i) => a.turns[i] !== s) ||
          !Array.isArray(a.replies) || a.replies.length > q.turns.length)
        throw Error('Saved thread does not match the question export');
      if (!a.instructionDigest || !/^[a-f0-9]{64}$/.test(a.instructionDigest) ||
          a.instructionDigest !== first.instructionDigest || a.requestedModel !== first.requestedModel ||
          a.requestedEffort !== first.requestedEffort)
        throw Error('Compare one model, effort, policy and instruction snapshot at a time');
    }
    for (const { id } of questions) {
      const thread = saved.get(id);
      const turns = matrix.get(id);
      if (!turns) throw Error('Missing matrix thread');
      let previousBlock = false;
      for (const [i, turn] of turns.entries()) {
        const raw = thread?.replies[i];
        const report = described.get(id + '.' + (i + 1));
        let currentBlock = false;
        if (raw || report) {
          if (!raw || !report || report.turn !== i + 1 || raw.question !== turn.say ||
              report.instructionDigest !== thread?.instructionDigest)
            throw Error('Expected a matching description for each saved turn');
          currentBlock = checkReply(raw, report);
        }
        const plan = raw && finalPlan(raw, previousBlock);
        if (routed && raw && thread) {
          const rule = presentationRule(thread.turns.slice(0, i + 1), capabilityCatalog, { previousBlock });
          if ((!raw.error && !plan) || raw.plans.some(p => p.ruleMode !== rule.name || p.decision !== 'defer'))
            throw Error('Presentation mode does not match the conversation');
        }
        previousBlock = currentBlock;
        if (raw?.plannerError) collection.plannerErrors++;
        if (raw?.error === 'tool requested') collection.stoppedAtTool++;
        if (raw && raw.rounds > 1 && plan?.reason === 'no-proposal' && !plan.origin)
          collection.noProposalAfterSearch++;
        const initial = raw?.plans[0];
        if (initial?.origin === 'planner' && initial.source === 'agent' &&
            plan?.origin === 'tool' && plan.source === 'agent') {
          handoff.compared++;
          const expectedFormat = turn.ideal.format;
          if (initial.decision === plan.decision) {
            if (plan.decision === expectedFormat) handoff.repeatedCorrect++;
            else handoff.repeatedWrong++;
          } else if (plan.decision === expectedFormat) handoff.corrected++;
          else if (initial.decision === expectedFormat) handoff.regressed++;
          else handoff.changedWrong++;
        }
        const source = plan?.origin ?? plan?.source ?? (raw && !raw.error ? 'none' : 'unavailable');
        const bucket = bySource[source] ??= counts();
        const { passed, actual } = score(turn, plan, report, source, total, bucket);
        if (plan?.ruleMode && actual) {
          const row = ruleModes[plan.ruleMode] ??= { answered: 0, correctFormat: 0, passed: 0 };
          row.answered++;
          if (actual === turn.ideal.format) row.correctFormat++;
          if (passed) row.passed++;
        }
        if (plan?.semantic) scoreObservation(semantic, id + '.' + (i + 1), initial, plan, passed);
      }
    }
  }
  return { golden, total, bySource, handoff, semantic, collection, ruleModes };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [questions, ...files] = process.argv.slice(2);
  try {
    if (!files.length || files.length % 2) throw Error();
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const runs: Run[] = [];
    for (let i = 0; i < files.length; i += 2)
      runs.push({ answers: read(files[i]), reports: read(files[i + 1]) });
    console.log(JSON.stringify(scoreProposals(read(questions), runs), null, 2));
  } catch {
    // JSON parse errors can otherwise include excerpts from held answers.
    console.error('Expected a question export and matching pairs of Python answer and description files for one policy.');
    process.exitCode = 1;
  }
}
