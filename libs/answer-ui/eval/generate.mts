/**
 * Ask a live model every question and keep what it streamed. Paid: one
 * request per turn. Scoring is separate, so saved answers can be scored again.
 *
 *   OPENAI_API_KEY=… npx tsx eval/generate.mts <questions.json> <system.txt> <out.json> [--effort <level>]
 *
 * Without --effort the request names none and the model uses its default.
 * Each reply records the effort the service says it used.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import OpenAI from 'openai';

export interface Question {
  id: string;
  domain: string;
  need: string;
  turns: string[];
}
export interface Turn {
  question: string;
  text: string;
  /** Milliseconds since the request, and the text length by then. */
  marks: [number, number][];
  ms: number;
  tokens?: number;
  /** Output tokens nobody sees, part of `tokens`. */
  reasoning?: number;
  /** Input tokens the service had read before. */
  cached?: number;
  /** When the service took the request up. */
  acceptedMs?: number;
  effort?: string;
  error?: string;
}
export interface Answer extends Question {
  replies: Turn[];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { effort: { type: 'string' } },
});
const [questionFile, systemFile, out] = positionals;
const effort = values.effort as OpenAI.ReasoningEffort | undefined;
const model = process.env['EVAL_MODEL'] ?? 'gpt-6.1-terra';
const questions: Question[] = JSON.parse(readFileSync(questionFile, 'utf8'));
const instructions = readFileSync(systemFile, 'utf8');
const client = new OpenAI({ maxRetries: 3, timeout: 120_000 });

async function ask(input: { role: 'user' | 'assistant'; content: string }[]) {
  const start = performance.now();
  const turn: Turn = { question: input[input.length - 1].content, text: '', marks: [], ms: 0 };
  try {
    const stream = await client.responses.create({
      model,
      instructions,
      input,
      stream: true,
      store: false,
      ...(effort ? { reasoning: { effort } } : {}),
    });
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') {
        turn.text += event.delta;
        turn.marks.push([Math.round(performance.now() - start), turn.text.length]);
      } else if (event.type === 'response.created') {
        turn.acceptedMs = Math.round(performance.now() - start);
      } else if (event.type === 'response.completed') {
        const { usage, reasoning } = event.response;
        turn.tokens = usage?.output_tokens;
        turn.reasoning = usage?.output_tokens_details?.reasoning_tokens;
        turn.cached = usage?.input_tokens_details?.cached_tokens;
        turn.effort = reasoning?.effort ?? undefined;
      } else if (event.type === 'response.failed' || event.type === 'response.incomplete')
        turn.error = event.type;
    }
  } catch (error) {
    turn.error = error instanceof Error ? error.message.slice(0, 200) : 'failed';
  }
  turn.ms = Math.round(performance.now() - start);
  return turn;
}

const answers: Answer[] = [];
const queue = [...questions];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      const history: { role: 'user' | 'assistant'; content: string }[] = [];
      const replies: Turn[] = [];
      for (const content of q.turns) {
        history.push({ role: 'user', content });
        const reply = await ask(history);
        replies.push(reply);
        if (reply.error) break;
        history.push({ role: 'assistant', content: reply.text });
      }
      answers.push({ ...q, replies });
    }
  })
);
answers.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(out, JSON.stringify(answers, null, 1));
const all = answers.flatMap((a) => a.replies);
console.log(`${all.length} replies, ${all.filter((r) => r.error).length} errors, ${all.reduce((n, r) => n + (r.tokens ?? 0), 0)} output tokens`);
