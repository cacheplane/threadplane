/**
 * Hand-authored examples for open threads. Use the same offline scoring and
 * gallery commands as for model replies. Never send these to the generator.
 *
 *   node --import tsx eval/reference.mts --verify
 *   node --import tsx eval/reference.mts questions.json answers.json
 */
import { writeFileSync } from 'node:fs';
import type { ReplyReport } from './describe.mts';
import type { Answer } from './generate.mts';
import { compareRuns, passesStrict } from './golden.mts';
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

/** A fresh run must cover every everyday area and demonstrate real edits. */
export function verifyReferenceReports(samples: Answer[], reports: ReplyReport[]) {
  if (!samples.length) throw Error('Empty reference set');
  const ids = new Set(samples.map(sample => sample.id));
  const everyday = loadMatrix().filter(thread => thread.suite === 'everyday');
  const areas = new Set(everyday.map(thread => thread.area));
  const covered = new Set(everyday.filter(thread => ids.has(thread.id)).map(thread => thread.area));
  const missing = [...areas].filter(area => !covered.has(area));
  if (missing.length) throw Error('Missing reference areas: ' + missing.join(', '));

  const result = compareRuns(samples, [reports]);
  const [run] = result.runs;
  if (!passesStrict(result) || Object.keys(run.kindsToReview).length)
    throw Error('Reference checks failed: ' + JSON.stringify(run.details?.slice(0, 5)));
  const blocks = reports.flatMap(report => report.blocks);
  const probes = blocks.flatMap(block => block.probes);
  // Golden also accepts legacy descriptions with outline differences alone.
  // A fresh probe must compare output beyond the control's own value.
  if (probes.some(probe => typeof probe.outputChanged !== 'boolean'))
    throw Error('Missing outputChanged evidence for an edit');
  const interactiveTurns = run.interactions.expected;
  if (!interactiveTurns || run.interactions.changed !== interactiveTurns)
    throw Error('Expected a changed result on every interactive turn');
  return {
    conversations: ids.size,
    areas: covered.size,
    turns: result.turns,
    interactiveTurns,
    metricChecks: run.metricChecks,
    blocks: blocks.length,
    probes: probes.length,
    changedProbes: probes.filter(probe => probe.outputChanged).length,
  };
}

if (import.meta.main) {
  const [, , questions, answers] = process.argv;
  if (questions === '--verify') {
    if (process.argv.length !== 3) throw Error('Fixture verification takes no files or options.');
    const { describeAnswers } = await import('./describe.mts');
    const samples = references();
    console.log(JSON.stringify(verifyReferenceReports(samples, await describeAnswers(samples)), null, 2));
  } else {
    if (!questions || !answers || questions === answers)
      throw Error('Usage: reference.mts <questions.json> <answers.json>');
    const samples = references();
    const inputs = samples.map(({ id, domain, need, turns }) => ({ id, domain, need, turns }));
    writeFileSync(questions, JSON.stringify(inputs, null, 2));
    writeFileSync(answers, JSON.stringify(samples, null, 2));
  }
}
