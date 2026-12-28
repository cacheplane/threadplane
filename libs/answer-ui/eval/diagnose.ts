import { type capabilityCatalog, selectInstructions, selectRule } from '../server/capabilities';
import { signatures } from '../server/contract';
import type { AnswerUiSelection } from '../src/settings';
import type { Answer, CollectionSettings, Question } from './generate.mjs';
import { equivalents } from './golden.mjs';
import { isHeld, loadMatrix, type Ideal } from './matrix.mjs';

const formatText = {
  prose: 'Respond in Markdown only. Do not emit an interactive block.',
  block: 'Return only the working ```answer-ui-v1 block. No text before or after it.',
  'prose+block': 'Answer briefly in Markdown, then include a working ```answer-ui-v1 block.',
};

export type Hint = { format: Ideal['format']; tags: string[] };

/** Only known tag names leave the matrix. No values, layouts, reference answers or checks. */
function components(ideal: Ideal) {
  const tags = new Set<string>();
  for (const { kind } of ideal.elements) {
    const name = Object.hasOwn(equivalents, kind) ? equivalents[kind][0] : kind;
    const tag = name.split(':')[0];
    if (tag !== 'text' && Object.hasOwn(signatures, tag)) tags.add(tag);
  }
  return [...tags];
}

/** Validate the complete open panel before sending any requests. */
export function diagnostics(
  arm: string, questions: Question[], history: Answer[],
  request?: CollectionSettings
) {
  if (!['replay', 'routed', 'format', 'capabilities'].includes(arm))
    throw Error('Expected --diagnose replay, routed, format or capabilities');
  const panel = new Map(loadMatrix().filter(t => !isHeld(t.id)).map(t => [t.id, t]));
  const saved = new Map(history.map(t => [t.id, t]));
  if (!questions.length || history.length !== questions.length || saved.size !== history.length)
    throw Error('Expected exactly one saved history per open conversation');
  // Older collections predate these fields. When present, compare the
  // request names rather than a provider's resolved snapshot or default.
  if (request && history.some(t =>
    (t.requestedModel !== undefined && t.requestedModel !== request.requestedModel) ||
    (t.requestedEffort !== undefined && t.requestedEffort !== request.requestedEffort) ||
    (t.instructionDigest !== undefined && t.instructionDigest !== request.instructionDigest)))
    throw Error('Use the same model, effort, policy and instructions as the saved history');
  const result = new Map<string, { previous: string[]; hints: (Hint | undefined)[] }>();
  for (const { id, domain, turns } of questions) {
    const thread = panel.get(id);
    const source = saved.get(id);
    if (!thread || !source || source.diagnostic || result.has(id) || domain !== thread.domain || source.domain !== domain ||
        turns.length !== thread.turns.length || turns.length !== source.turns.length ||
        turns.length !== source.replies.length || turns.some((q, i) => {
          const r = source.replies[i];
          // The hand-authored references have the same shape as a collection,
          // but no provider usage or selected instructions. Never replay them.
          return q !== thread.turns[i].say || q !== source.turns[i] || q !== r?.question ||
            r.error || typeof r.text !== 'string' || !r.text.trim() ||
            !(r.tokens && r.tokens > 0 && r.instructionUnits && r.instructionUnits > 0 && r.marks.length);
        })) throw Error('Diagnostics require complete, matching open conversations');
    result.set(id, {
      previous: source.replies.map(r => r.text),
      hints: thread.turns.map(({ ideal }) => arm === 'replay' || arm === 'routed' ? undefined : {
        format: ideal.format,
        tags: arm === 'capabilities' && ideal.format !== 'prose' ? components(ideal) : [],
      }),
    });
  }
  return result;
}

/** Resolve the trusted directive without inferring a fixed format from conditional wording. */
export function presentationRule(
  questions: string[], catalog: typeof capabilityCatalog, context: AnswerUiSelection
) {
  const rule = selectRule(questions, catalog, { ...context, intent: 'rules' });
  if (!rule) throw Error('Expected a catalog format directive');
  return { name: rule.name, text: rule.text };
}

/** Keep the core contract even for a prose decision. Change only the final directive. */
export function routedInstructions(
  questions: string[], catalog: typeof capabilityCatalog, context: AnswerUiSelection
) {
  const { previousBlock, previousMessage, rendered } = context;
  return selectInstructions(questions, catalog, {
    intent: 'agent', presentation: 'rules', previousBlock, previousMessage, rendered,
  });
}

/** Replace the format decision, retaining the same catalog and topic window. */
export function guidedInstructions(
  questions: string[], catalog: typeof capabilityCatalog, context: AnswerUiSelection, hint: Hint
) {
  const { format, tags } = hint;
  const text = formatText[format] + (tags.length ? ' Suggested components: ' + tags.join(', ') + '.' : '');
  // Keep the exact same capability payload for the format comparison,
  // even when a plain-text route omitted the JSX contract.
  const modes = tags.length
    ? [{ name: 'guided', pattern: '', text }]
    : catalog.modelIntent.modes.map(mode => ({ ...mode, text, renderedText: text }));
  const groups = catalog.groups.map(group =>
    tags.some(tag => group.text.split('\n').some(line => line.startsWith(tag + ': ')))
      ? { ...group, pattern: '' } : group);
  return selectInstructions(questions, {
    ...catalog, groups, modelIntent: { ...catalog.modelIntent, modes },
  }, { ...context, intent: 'model' });
}
