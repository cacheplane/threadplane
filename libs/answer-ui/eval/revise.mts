/**
 * Gives a model its own replies with a picture of each as a reader sees it, and
 * one chance to send a better one.
 *   node --import tsx eval/revise.mts <answers.json> <shots-dir> <system.txt> <out.json> --dry-run [--effort <level>]
 *   See DEVELOPMENT.md for the shared recording, stage and budget options.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import OpenAI from 'openai';
import { budgetFlags, checkBudget, checkQuota, publish, recorded } from './budget.mts';
import type { Answer, Turn } from './generate.mts';
import { revisedReply, revisionSettings } from './revision';

const { values, positionals } = parseArgs({
  allowPositionals: true, options: { effort: { type: 'string' }, ...budgetFlags },
});
if (positionals.length !== 4) throw Error('Expected answers, screenshots, instructions and an output path.');
const [from, shots, systemFile, out] = positionals;
const model = process.env['EVAL_MODEL'] ?? 'gpt-6.1-terra';
const effort = values.effort as OpenAI.ReasoningEffort | undefined;
const instructions = readFileSync(systemFile, 'utf8');
const request = `This picture shows your last message as the person sees it on a phone. The controls work. Look at it as the best teacher in the field would, who has this one person in front of them, and find what is weakest:
- Is the first line their answer, right for their case in practice? Work the main figure again.
- Does the picture show the reason at a glance, with their own things in it? Or does it repeat words, leave a large gap, crowd its names or show nothing they did not know?
- Does each control change something they want to know next? Is a figure said twice?
- What will catch them next that you have not said, or what did you say that they do not need?
Then send the whole message again, better: change what is weak, replace a poor picture with the right one, cut what adds nothing, keep what is good. Do not mention this review, the picture or an earlier version. If it cannot be better, send it as it is.`;

const answers = JSON.parse(readFileSync(from, 'utf8')) as Answer[];
const jobs = answers.flatMap((a) => a.replies.map((_, i) => ({ a, i })));
const journal = checkBudget(values, jobs.length, `revision, ${model}, ${jobs.length} saved replies`,
  answers.map(a => a.id), out);
if (!journal) process.exit(0);
const client = values.live ? new OpenAI({ maxRetries: 0, timeout: 120_000 }) : undefined;
const fresh = new Map<Turn, Turn>();
let errors = 0;
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { a, i } = job;
      const reply = a.replies[i];
      const picture = join(shots, `${a.id}.${i + 1}.png`);
      if (!existsSync(picture)) throw Error('No picture ' + picture);
      const input: OpenAI.Responses.ResponseInput = a.replies.slice(0, i + 1).flatMap((r) => [
        { role: 'user' as const, content: r.question },
        { role: 'assistant' as const, content: r.text },
      ]);
      input.push({
        role: 'user',
        content: [
          { type: 'input_text', text: request },
          { type: 'input_image', detail: 'auto', image_url: 'data:image/png;base64,' + readFileSync(picture).toString('base64') },
        ],
      });
      const params = { model, instructions, input, store: false, max_output_tokens: journal.limits.maxOutputTokens,
        ...(effort ? { reasoning: { effort } } : {}) };
      const result = await recorded(journal, { kind: 'revise', params }, async () => {
        const start = performance.now();
        if (!client) throw Error('Cannot collect during replay.');
        const answer = await client.responses.create(params);
        checkQuota(answer.error);
        const value = { text: answer.output_text, model: answer.model, effort: answer.reasoning?.effort ?? undefined,
          tokens: answer.usage?.output_tokens };
        return { value, ms: Math.round(performance.now() - start),
          error: answer.status === 'completed' && answer.output_text ? undefined : 'incomplete revision',
          inputTokens: answer.usage?.input_tokens, outputTokens: answer.usage?.output_tokens,
          totalTokens: answer.usage?.total_tokens };
      });
      if (result.error) errors++;
      fresh.set(reply, revisedReply(reply, result, model, instructions, !!values['capture-instructions']));
    }
  })
);
for (const a of answers) {
  Object.assign(a, revisionSettings(a, model, effort ?? 'default', instructions, request));
  a.replies = a.replies.map((r) => fresh.get(r) ?? r);
}
publish(journal, out, answers);
const all = answers.flatMap((a) => a.replies);
const times = all.map((r) => r.ms).sort((x, y) => x - y);
console.log(`${fresh.size - errors} revised, ${errors} errors, median ${times[times.length >> 1] / 1000} s for both passes`);
