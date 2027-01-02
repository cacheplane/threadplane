/**
 * Ask a live model every question and keep what it streamed. Paid: one
 * request per turn. Scoring is separate, so saved answers can be scored again.
 *
 *   node --import tsx eval/generate.mts <questions.json> <system.txt> <out.json> --dry-run [--effort <level>] [--catalog]
 *   See DEVELOPMENT.md for the shared recording, stage and budget options.
 *   With --catalog pass the frozen output of instructions --catalog instead of system.txt.
 *   --model-intent selects the hybrid policy. --agent-intent skips language rules.
 *   Only for open diagnostics, pair --history <saved.json> with
 *   --diagnose replay|routed for agent, replay|format|capabilities for model.
 *
 * Without --effort the request names none and the model uses its default.
 * Each reply records the effort the service says it used.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import OpenAI from 'openai';
import { budgetFlags, checkBudget, checkQuota, publish, recorded, type Evidence } from './budget.mts';
import type { Hint } from './diagnose';
import { needsControls, replyInspector } from './rendered';
import { capabilityCatalog, selectInstructions } from './legacy/index';

export interface Question {
  id: string;
  domain: string;
  need: string;
  turns: string[];
}
export interface Turn extends Evidence {
  question: string;
  text: string;
  /** Milliseconds since the request, and the text length by then. */
  marks: [number, number][];
  ms: number;
  tokens?: number;
  model?: string;
  /** Size of the selected system instructions, in UTF-16 code units. */
  instructionUnits?: number;
  /** Output tokens nobody sees, part of `tokens`. */
  reasoning?: number;
  /** Input tokens the service had read before. */
  cached?: number;
  /** When the service took the request up. */
  acceptedMs?: number;
  effort?: string;
  error?: string;
}
export interface CollectionSettings {
  requestedModel: string;
  requestedEffort: string;
  instructionDigest: string;
}
export interface Answer extends Question, Partial<CollectionSettings> {
  replies: Turn[];
  diagnostic?: string;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    diagnose: { type: 'string' }, history: { type: 'string' }, effort: { type: 'string' },
    catalog: { type: 'boolean' }, 'model-intent': { type: 'boolean' }, 'agent-intent': { type: 'boolean' },
    ...budgetFlags,
  },
});
if (positionals.length !== 3) throw Error('Expected a question export, instructions and an output path.');
const [questionFile, systemFile, out] = positionals;
const effort = values.effort as OpenAI.ReasoningEffort | undefined;
const model = process.env['EVAL_MODEL'] ?? 'gpt-6.1-terra';
const questions: Question[] = JSON.parse(readFileSync(questionFile, 'utf8'));
const system = readFileSync(systemFile, 'utf8');
if (values['model-intent'] && values['agent-intent']) throw Error('Choose one intent policy.');
const policy = !values.catalog ? 'static' : values['agent-intent'] ? 'agent' : values['model-intent'] ? 'model' : 'rules';
const request: CollectionSettings = {
  requestedModel: model,
  requestedEffort: effort ?? 'default',
  instructionDigest: createHash('sha256').update(policy + '\n' + system).digest('hex'),
};
const catalog: typeof capabilityCatalog | undefined = values.catalog ? JSON.parse(system) : undefined;
if (values.catalog && catalog?.version !== capabilityCatalog.version)
  throw new Error('Expected a matching instructions --catalog snapshot.');
if (values['model-intent'] && !catalog?.modelIntent)
  throw new Error('--model-intent needs a --catalog snapshot containing modelIntent.');
if (values['agent-intent'] && !catalog?.agentIntent)
  throw new Error('--agent-intent needs a --catalog snapshot containing agentIntent.');
const { diagnose, history: saved } = values;
if (diagnose !== undefined || saved !== undefined) {
  const allowed = policy === 'agent' ? ['replay', 'routed']
    : policy === 'model' ? ['replay', 'format', 'capabilities'] : [];
  if (!diagnose || !saved || !allowed.includes(diagnose))
    throw Error('Supply a matching --diagnose and --history with --catalog and an intent policy.');
}
// The ordinary collection path never loads the matrix or its target formats.
const experiment = diagnose ? await import('./diagnose.js') : undefined;
const plan = experiment && diagnose && saved
  ? experiment.diagnostics(diagnose, questions, JSON.parse(readFileSync(saved, 'utf8')), request)
  : undefined;

// Every worker issues at most one request per turn, including diagnostic replays.
if (!Array.isArray(questions) || !questions.length || questions.some(q =>
  !Array.isArray(q?.turns) || !q.turns.length || !q.turns.every(t => typeof t === 'string' && t.trim())
)) throw Error('Expected a nonempty question export with text turns.');
const calls = questions.reduce((sum, q) => sum + q.turns.length, 0);
const ledger = checkBudget(values, calls, `${policy}, ${model}, ${questions.length} threads, ${calls} turns`,
  questions.map(q => q.id), out);
if (!ledger) process.exit(0);

const inspect = policy === 'agent' && diagnose !== 'routed' ? undefined : await replyInspector(needsControls(catalog));
const client = values.live ? new OpenAI({ maxRetries: 0, timeout: 120_000 }) : undefined;
const journal = ledger;

async function ask(input: { role: 'user' | 'assistant'; content: string }[], hint?: Hint) {
  const last = input.at(-2);
  const recent = input.filter(m => m.role === 'user').map(m => m.content);
  const context = inspect && catalog && last?.role === 'assistant' ? inspect(last.content) : {};
  function systemInstructions() {
    if (!catalog || policy === 'static') return system;
    if (experiment && diagnose === 'routed') return experiment.routedInstructions(recent, catalog, context);
    if (hint && experiment) return experiment.guidedInstructions(recent, catalog, context, hint);
    return selectInstructions(recent, catalog, { ...context, intent: policy });
  }
  const instructions = systemInstructions();
  const turn: Omit<Turn, 'question'> = { text: '', marks: [], ms: 0, instructionUnits: instructions.length };
  const params = {
    model, instructions, input, stream: true as const, store: false, max_output_tokens: journal.limits.maxOutputTokens,
    ...(effort ? { reasoning: { effort } } : {}),
  };
  const { value, ...evidence } = await recorded(journal, { kind: 'generate', params, diagnose }, async () => {
    const start = performance.now();
    if (!client) throw Error('Cannot collect during replay.');
    const stream = await client.responses.create(params);
    let inputTokens: number | undefined;
    let totalTokens: number | undefined;
    let completed = false;
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') {
        turn.text += event.delta;
        turn.marks.push([Math.round(performance.now() - start), turn.text.length]);
      } else if (event.type === 'response.created') {
        turn.acceptedMs = Math.round(performance.now() - start);
      } else if (event.type === 'response.completed') {
        completed = true;
        const { usage, reasoning } = event.response;
        turn.model = event.response.model;
        inputTokens = usage?.input_tokens;
        totalTokens = usage?.total_tokens;
        turn.tokens = usage?.output_tokens;
        turn.reasoning = usage?.output_tokens_details?.reasoning_tokens;
        turn.cached = usage?.input_tokens_details?.cached_tokens;
        turn.effort = reasoning?.effort ?? undefined;
      } else if (event.type === 'response.failed' || event.type === 'response.incomplete' || event.type === 'error') {
        checkQuota(event.type === 'error' ? event : event.response.error);
        turn.error = event.type;
      }
    }
    if (!completed) turn.error ??= 'Stream ended before response.completed';
    return { value: turn, error: turn.error, inputTokens, totalTokens, outputTokens: turn.tokens, ms: Math.round(performance.now() - start) };
  });
  return { question: input[input.length - 1].content, ...(value ?? { ...turn, text: '', marks: [] }), ...evidence,
    instructions: values['capture-instructions'] ? instructions : undefined };
}

const answers: Answer[] = [];
const queue = [...questions];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      const history: { role: 'user' | 'assistant'; content: string }[] = [];
      const replies: Turn[] = [];
      const fixed = plan?.get(q.id);
      for (const [i, content] of q.turns.entries()) {
        history.push({ role: 'user', content });
        const reply = await ask(history, fixed?.hints[i]);
        replies.push(reply);
        if (reply.error) break;
        history.push({ role: 'assistant', content: fixed?.previous[i] ?? reply.text });
      }
      answers.push({ ...q, replies, ...request, diagnostic: diagnose });
    }
  })
);
answers.sort((a, b) => a.id.localeCompare(b.id));
publish(journal, out, answers);
const all = answers.flatMap((a) => a.replies);
console.log(`${all.length} replies, ${all.filter((r) => r.error).length} errors, ${all.reduce((n, r) => n + (r.tokens ?? 0), 0)} output tokens`);
