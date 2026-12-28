/**
 * Score fresh answers to the same frozen final calls, with and without the
 * inferred interaction phrase. No generated answer becomes a later input.
 *
 *   node --import tsx eval/interaction.mts questions.json kept1.json omitted1.json [kept2.json omitted2.json ...]
 */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { Question } from './generate.mts';
import { arm, score, validateFrozen, type Saved } from './frozen.mts';

export type InteractionPair = { kept: Saved[]; omitted: Saved[] };

function outcomes() {
  return { both: 0, keptOnly: 0, omittedOnly: 0, neither: 0 };
}

function outcome(kept: boolean, omitted: boolean) {
  return kept ? (omitted ? 'both' : 'keptOnly') : (omitted ? 'omittedOnly' : 'neither');
}

function counts() {
  return { pairs: 0, passed: outcomes(), unavailable: 0, correctFormat: outcomes(), formatChanged: 0 };
}

export async function scoreInteraction(questions: Question[], pairs: InteractionPair[]) {
  const { turns, evidence, runs } = validateFrozen(questions, pairs, 'interaction', ['kept', 'omitted'],
    (_, row, _arm, first) => {
      if ((row.interaction === null && row.capabilities.length) ||
          (first && !isDeepStrictEqual(first.capabilities, row.capabilities)))
        throw Error('Expected identical capability groups');
    });
  const kept = await arm(questions, runs.map(p => p.first));
  const omitted = await arm(questions, runs.map(p => p.second));
  const paired = { passedEveryRun: outcomes() };
  const attempts = {
    total: counts(),
    byInteraction: { read: counts(), active: counts(), unspecified: counts(), none: counts() },
    byExpectedFormat: { prose: counts(), 'prose+block': counts(), block: counts() },
  };
  for (const [i, turn] of turns.entries()) {
    const action = evidence[i].interaction;
    const group = action === null ? 'none' : action === 'read' || action === 'unspecified' ? action : 'active';
    const expected = turn.ideal.format;
    let keptAll = true, omittedAll = true;
    for (const [j, run] of kept.reports.entries()) {
      const a = score(turn, run[i]);
      const b = score(turn, omitted.reports[j][i]);
      keptAll &&= a.passed;
      omittedAll &&= b.passed;
      for (const bucket of [attempts.total, attempts.byInteraction[group], attempts.byExpectedFormat[expected]]) {
        bucket.pairs++;
        bucket.passed[outcome(a.passed, b.passed)]++;
        // A provider error fails the turn but reveals no presentation choice.
        if (!a.format || !b.format) bucket.unavailable++;
        else {
          bucket.correctFormat[outcome(a.format === expected, b.format === expected)]++;
          if (a.format !== b.format) bucket.formatChanged++;
        }
      }
    }
    paired.passedEveryRun[outcome(keptAll, omittedAll)]++;
  }
  return { turns: turns.length, kept: kept.summary, omitted: omitted.summary, paired, attempts };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const [questions, ...files] = process.argv.slice(2);
    if (!files.length || files.length % 2) throw Error();
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const pairs: InteractionPair[] = [];
    for (let i = 0; i < files.length; i += 2)
      pairs.push({ kept: read(files[i]), omitted: read(files[i + 1]) });
    console.log(JSON.stringify(await scoreInteraction(read(questions), pairs), null, 2));
  } catch {
    // Even a JSON parser error can quote private content.
    console.error('Expected an open question export and matching kept/omitted interaction replay pairs.');
    process.exitCode = 1;
  }
}
