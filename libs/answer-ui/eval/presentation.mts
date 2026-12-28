/** Compare final presentation guidance while holding the transcript and specialist groups fixed. */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { capabilityCatalog } from '../server/capabilities';
import { presentationRule } from './diagnose';
import { arm, score, validateFrozen, type Saved } from './frozen.mts';
import type { Question } from './generate.mts';

export type PresentationPair = { free: Saved[]; routed: Saved[] };

// A mode can describe several possible formats. Verify the selected directive
// against the anchor history, then score what the reader actually received.
function checkModes(thread: Saved) {
  let stopped = false;
  for (const [i, row] of thread.replies.entries()) {
    if (row.error === 'no context') {
      if (row.ruleMode !== null || row.previousBlock !== null)
        throw Error('Unexpected evidence for a missing context');
      stopped = true;
      continue;
    }
    if (stopped || typeof row.previousBlock !== 'boolean' || (!i && row.previousBlock))
      throw Error('Invalid anchor history');
    const mode = presentationRule(thread.turns.slice(0, i + 1), capabilityCatalog,
      { previousBlock: row.previousBlock });
    if (row.ruleMode !== mode.name) throw Error('Rule mode disagrees with the host');
  }
}

function outcomes() {
  return { both: 0, freeOnly: 0, routedOnly: 0, neither: 0 };
}

function outcome(free: boolean, routed: boolean) {
  return free ? (routed ? 'both' : 'freeOnly') : (routed ? 'routedOnly' : 'neither');
}

function counts() {
  return {
    turns: 0, attempts: 0, unavailable: 0, formatChanged: 0,
    passedEveryRun: outcomes(), passed: outcomes(), correctFormat: outcomes(),
    repeatedOmissions: { free: 0, routed: 0 }, repeatedUnwanted: { free: 0, routed: 0 },
  };
}

export async function scorePresentation(questions: Question[], pairs: PresentationPair[]) {
  const { turns, evidence, runs } = validateFrozen(questions, pairs, 'presentation', ['free', 'routed'],
    (_, row, _side, first) => {
      if (row.error === 'no context' && row.text) throw Error('Unexpected reply without a context');
      if (first && (first.previousBlock !== row.previousBlock || first.ruleMode !== row.ruleMode ||
          !isDeepStrictEqual(first.capabilities, row.capabilities)))
        throw Error('Expected identical routing evidence and capabilities');
    });
  runs[0].first.forEach(checkModes);
  const free = await arm(questions, runs.map(p => p.first));
  const routed = await arm(questions, runs.map(p => p.second));
  const total = counts();
  const byFormat = { prose: counts(), 'prose+block': counts(), block: counts() };
  const byMode: Record<string, ReturnType<typeof counts>> = {};
  for (const [i, turn] of turns.entries()) {
    const expected = turn.ideal.format;
    const mode = evidence[i].ruleMode ?? 'noContext';
    const buckets = [total, byFormat[expected], byMode[mode] ??= counts()];
    const left = free.reports.map(run => score(turn, run[i]));
    const right = routed.reports.map(run => score(turn, run[i]));
    const strict = outcome(left.every(r => r.passed), right.every(r => r.passed));
    for (const row of buckets) {
      row.turns++;
      row.passedEveryRun[strict]++;
      for (const [j, a] of left.entries()) {
        const b = right[j];
        row.attempts++;
        row.passed[outcome(a.passed, b.passed)]++;
        if (!a.format || !b.format) {
          row.unavailable++;
          continue;
        }
        if (a.format !== b.format) row.formatChanged++;
        row.correctFormat[outcome(a.format === expected, b.format === expected)]++;
      }
      // Match the golden repeat counts independently for each arm. One
      // unavailable sample prevents a repeated miss on that side only.
      if (runs.length > 1) for (const [side, answers] of [['free', left], ['routed', right]] as const) {
        if (expected === 'prose+block' && answers.every(a => a.format === 'prose')) row.repeatedOmissions[side]++;
        if (expected === 'prose' && answers.every(a => a.format && a.format !== 'prose')) row.repeatedUnwanted[side]++;
      }
    }
  }
  return { free: free.summary, routed: routed.summary, total, byFormat, byMode };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const [questions, ...files] = process.argv.slice(2);
    if (!files.length || files.length % 2) throw Error();
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const pairs: PresentationPair[] = [];
    for (let i = 0; i < files.length; i += 2)
      pairs.push({ free: read(files[i]), routed: read(files[i + 1]) });
    console.log(JSON.stringify(await scorePresentation(read(questions), pairs), null, 2));
  } catch {
    console.error('Expected an open question export and matching pairs of free and routed presentation files.');
    process.exitCode = 1;
  }
}
