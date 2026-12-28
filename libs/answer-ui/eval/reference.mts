/**
 * Hand-authored examples for open threads. Use the same offline scoring and
 * gallery commands as for model replies. Never send these to the generator.
 *
 *   node --import tsx eval/reference.mts questions.json answers.json
 */
import { writeFileSync } from 'node:fs';
import type { Answer } from './generate.mts';
import { isHeld, loadMatrix, questionsFor } from './matrix.mts';
import { followups } from './reference/followups.mjs';
import { local } from './reference/local.mjs';
import { math } from './reference/math.mjs';
import { presentation } from './reference/presentation.mjs';
import { programming } from './reference/programming.mjs';
import { science } from './reference/science.mjs';

const writing = {
  'editing-clarity-01': [
    'Please send me your slide titles by Thursday at noon.',
    'Could you send me your slide titles by Friday at noon? Thanks so much!',
    'Slide titles due Friday at noon',
  ],
  'summaries-actions-08': [
    `\`\`\`answer-ui-v1
function Answer() {
  const [done, setDone] = useState([false, false, true])
  return <stack>
    <steps label="Event setup" items={[["Print maps","Jo"],["Bring badges","Kim"],["Set out pens","Terry"]]}
      checked={done} onChange={(i, on, all) => setDone(all)} />
  </stack>
}
\`\`\``,
    'Jo, please print the maps.  \nKim, please bring the badges.',
  ],
};

export function references(): Answer[] {
  const matrix = new Map(loadMatrix().map((thread) => [thread.id, thread]));
  const examples: Record<string, string[]> = {
    ...programming, ...math, ...science, ...writing, ...local, ...followups, ...presentation,
  };
  return Object.entries(examples).map(([id, texts]) => {
    const thread = matrix.get(id);
    if (!thread || thread.suite !== 'everyday' || isHeld(id) || texts.length !== thread.turns.length)
      throw Error('Expected one complete open conversation for ' + id);
    const [q] = questionsFor([thread]);
    return {
      ...q,
      replies: texts.map((text, i) => ({ question: q.turns[i], text, marks: [], ms: 0 })),
    };
  });
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [, , questions, answers] = process.argv;
  if (!questions || !answers || questions === answers)
    throw Error('Usage: reference.mts <questions.json> <answers.json>');
  const samples = references();
  const inputs = samples.map(({ id, domain, need, turns }) => ({ id, domain, need, turns }));
  writeFileSync(questions, JSON.stringify(inputs, null, 2));
  writeFileSync(answers, JSON.stringify(samples, null, 2));
}
