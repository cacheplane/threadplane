import { isHeld } from '../eval/partition';
import { readReply } from '../eval/reply';
import { answerUiLimits } from '@threadplane/content/messages';
import {
  capabilityCatalog,
  selectInstructions,
  selectRule,
} from '../server/capabilities';
import { agentPlan } from '../server/agent-intent';
import type { AnswerUiRendered } from '../src/settings';

type Data = Record<string, unknown>;
function record(v: unknown): Data {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw Error('Expected a JSON object.');
  return v as Data;
}

const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const strings = (v: unknown) =>
  Array.isArray(v) && v.every((s) => typeof s === 'string')
    ? (v as string[])
    : [];

export function readCollection(value: unknown) {
  if (!Array.isArray(value) || value.length === 0)
    throw Error('Choose an open collection.');
  const seen = new Set<string>();
  return value.map((item) => {
    const thread = record(item);
    const id = str(thread.id);
    if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || seen.has(id))
      throw Error('Invalid or duplicate thread ID.');
    if (isHeld(id))
      throw Error('For held-out data, load only aggregate scores.');
    seen.add(id);
    const prompts = strings(thread.turns);
    const replies: unknown[] = Array.isArray(thread.replies)
      ? thread.replies
      : [];
    if (!replies.length || replies.length > prompts.length)
      throw Error('Expected a saved answer collection.');
    return {
      id,
      replies: replies.map((item, i) => {
        const r = record(item);
        if (r.question !== prompts[i] || typeof r.text !== 'string')
          throw Error('Mismatched reply.');
        const usage = record(r.usage ?? {});
        const plans = Array.isArray(r.plans) ? r.plans.map(record) : [];
        const rounds = num(r.rounds);
        // Never attribute an earlier tool step to a missing final invocation.
        const final =
          rounds && rounds === plans.length && r.error !== 'tool requested'
            ? plans.at(-1)
            : undefined;
        if (final?.semantic !== undefined) record(final.semantic);
        const marks: [number, number][] = [];
        for (const mark of Array.isArray(r.marks) ? r.marks : []) {
          const [ms, end] = Array.isArray(mark) ? mark : [];
          if (
            num(ms) === undefined ||
            ms < (marks.at(-1)?.[0] ?? 0) ||
            !Number.isSafeInteger(end) ||
            end < (marks.at(-1)?.[1] ?? 0) ||
            end > r.text.length
          )
            throw Error('Invalid stream timing.');
          marks.push([ms, end]);
        }
        return {
          question: prompts[i],
          text: r.text,
          error: str(r.error),
          plannerError: str(r.plannerError),
          toolStop: str(r.toolStop),
          toolError: str(r.toolError),
          marks,
          ms: num(r.ms),
          instructions: str(r.instructions),
          model: str(r.model) ?? str(thread.requestedModel),
          input: num(usage.inputTokens),
          output: num(usage.outputTokens) ?? num(r.tokens),
          cost: num(usage.costMicros),
          estimated: usage.estimated === true,
          calls: num(usage.calls),
          plans,
          final,
        };
      }),
    };
  });
}
export type Collection = ReturnType<typeof readCollection>;
export type Reply = Collection[number]['replies'][number];

export function usageSummary(reply: Reply) {
  const estimate = reply.estimated ? '≈ ' : '';
  return [
    reply.model,
    reply.ms !== undefined && reply.ms + ' ms',
    reply.calls !== undefined && reply.calls + (reply.calls === 1 ? ' call' : ' calls'),
    reply.input !== undefined && estimate + reply.input + ' input tokens',
    reply.output !== undefined && estimate + reply.output + ' output tokens',
    reply.cost !== undefined && estimate + '$' + (reply.cost / 1e6).toFixed(6),
    reply.estimated && 'Includes reserved usage',
  ].filter(Boolean).join(' · ');
}

export function delivered(reply: Reply) {
  if (reply.error || reply.text.length > answerUiLimits().messageUnits) return 'Unavailable';
  const message = readReply(reply.text);
  const blocks = message.parts.filter(p => p.type === 'answer-ui');
  if (blocks.some(p => p.reason)) return 'Incomplete block';
  if (!blocks.length) return message.copyText.trim() ? 'Prose' : 'Empty';
  return message.copyText.trim() ? 'Prose and block' : 'Block';
}

export function inspectPolicies(
  questions: string[],
  reply: Reply,
  rendered?: AnswerUiRendered
) {
  const context = {
    previousBlock: !!rendered,
    previousMessage: rendered?.message,
    rendered,
  };
  const rule = selectRule(questions, capabilityCatalog, context);
  const rules = selectInstructions(questions, capabilityCatalog, context);
  const groups = capabilityCatalog.groups
    .filter((group) => rules.includes(group.text))
    .map((group) => group.name);
  const last = reply.final;
  const ids = { turnId: 'preview', invocationId: 'final' };
  const proposal =
    last?.reason !== 'accepted'
      ? undefined
      : last.semantic
      ? {
          ...record(last.semantic), ...ids,
          ...(record(last.semantic).followUp === undefined ? { version: 2 }
            : { version: 3, previousMessage: rendered?.message }),
        }
      : {
          ...ids,
          version: 1,
          format: last.decision,
          capabilities: strings(last.capabilities),
        };
  const current = agentPlan(
    { ...ids, ...context, proposal },
    capabilityCatalog,
    str(last?.ruleMode) ? () => rule?.text : undefined
  );
  return [
    {
      title: 'Current rules',
      decision: rule?.name ?? 'Full catalog',
      groups,
      instructions: rules,
      reason: rule?.text ?? 'No matching rule',
    },
    {
      title: 'Current agent policy',
      decision: current.decision,
      groups: current.capabilities,
      instructions: current.instructions,
      reason: current.reason,
    },
  ];
}

export interface Metric {
  name: string;
  count: number;
  total: number;
  lower: boolean;
}
// Keep only fixed aggregate fields. No per-case detail enters the score view.
export function readScores(value: unknown) {
  const report = record(value);
  const golden = record(report.golden ?? report);
  const turns = num(golden.turns);
  if (!turns || !Array.isArray(golden.runs) || !golden.runs.length)
    throw Error('Choose golden or proposal scores.');
  const metrics: Metric[] = [];
  function add(name: string, n: unknown, outOf: unknown, lower = false) {
    const total = num(outOf);
    const count = num(n);
    if (total === 0 && count === 0) return;
    if (
      !total ||
      count === undefined ||
      !Number.isSafeInteger(total) ||
      !Number.isSafeInteger(count) ||
      count > total
    )
      throw Error('Invalid score for ' + name);
    metrics.push({ name, count, total, lower });
  }
  add('Turns passing every run', golden.passedEveryRun, turns);
  if (golden.threads) {
    const t = record(golden.threads);
    add('Whole conversations', t.passedEveryRun, t.total);
  }
  if (report.semantic) {
    const s = record(report.semantic);
    add('Intent · primary goal', s.primaryGoal, s.labeled);
    add('Intent · interaction', s.interaction, s.labeled);
    add('Capabilities · mapped groups', s.mappedGroups, s.labeled);
  }
  const outcomes = record(golden.outcomes);
  if (golden.formatConsistency)
    add(
      'Consistent correct format',
      record(golden.formatConsistency).correct,
      turns
    );
  add('Format errors only', outcomes.formatOnly, turns, true);
  add('Generation errors only', outcomes.generationOnly, turns, true);
  add('Both errors', outcomes.both, turns, true);
  add('Unavailable', outcomes.unavailable, turns, true);
  add('Conflicting targets', outcomes.conflictingTarget, turns, true);
  let changed = 0,
    expected = 0;
  for (const run of golden.runs) {
    const counts = record(record(run).interactions);
    changed += num(counts.changed) ?? NaN;
    expected += num(counts.expected) ?? NaN;
  }
  add('Edits changing output', changed, expected);
  return {
    metrics,
    runs: golden.runs.length,
    turns,
    panel: str(golden.panel),
    diagnostic: str(golden.diagnostic),
  };
}
