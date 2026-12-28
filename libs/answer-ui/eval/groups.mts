/** Compare inferred and independently labeled specialist groups on the same open conversations. */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { capabilityCatalog } from '../server/capabilities';
import type { ReplyReport } from './describe.mts';
import { arm, score, validateFrozen, type FrozenReply, type Saved } from './frozen.mts';
import type { Question } from './generate.mts';
import { observableGroups, renderedGroups } from './group-usage.mts';
import { labeledSubjects } from './semantics.mts';

export type GroupPair = { inferred: Saved[]; labeled: Saved[] };

function groups(subjects: readonly string[]) {
  const mapping = capabilityCatalog.semantic.subjects;
  if (!Array.isArray(subjects) || subjects.length > 3 || new Set(subjects).size !== subjects.length ||
      subjects.some(s => typeof s !== 'string' || !Object.hasOwn(mapping, s)))
    throw Error('Unknown or duplicate subject');
  const selected = new Set(subjects.flatMap(s => mapping[s as keyof typeof mapping]));
  return capabilityCatalog.groups.map(g => g.name).filter(name => selected.has(name));
}

function checkOffer(key: string, row: FrozenReply, side: keyof GroupPair) {
  const labeled = labeledSubjects(key);
  if (row.subjects === undefined || (row.subjects === null) !== (row.interaction === null))
    throw Error('Incomplete observation');
  const subjects = side === 'inferred' ? row.subjects ?? [] : labeled;
  const expected = row.error === 'no context' ? [] : groups(subjects);
  if (!isDeepStrictEqual(row.capabilities, expected)) throw Error('Incorrect specialist offer');
}

function outcomes() {
  return { both: 0, inferredOnly: 0, labeledOnly: 0, neither: 0 };
}

function outcome(inferred: boolean, labeled: boolean) {
  return inferred ? (labeled ? 'both' : 'inferredOnly') : (labeled ? 'labeledOnly' : 'neither');
}

function usage() {
  return {
    frames: 0, coreOnly: 0, passedCoreOnly: 0, usedOutsideOffer: 0, usedAdded: 0,
    observableTarget: 0, offeredTarget: 0, usedTarget: 0,
  };
}

function counts() {
  return {
    turns: 0, attempts: 0, unavailable: 0, formatChanged: 0,
    passedEveryRun: outcomes(), passed: outcomes(), correctFormat: outcomes(),
    inferred: usage(), labeled: usage(),
  };
}

// Count each outcome at most once per answer, on pairs with two usable replies.
// A correct answer can use core components alone, or even render an unoffered tag.
function observe(
  u: ReturnType<typeof usage>, report: ReplyReport, passed: boolean, offered: string[],
  target: string[], added: string[],
) {
  const used = renderedGroups(report);
  if (target.length) u.observableTarget++;
  if (target.some(g => offered.includes(g))) u.offeredTarget++;
  if (used.some(g => target.includes(g))) u.usedTarget++;
  if (used.some(g => added.includes(g))) u.usedAdded++;
  if (used.some(g => !offered.includes(g))) u.usedOutsideOffer++;
  if (report.blocks.some(b => !b.failure && b.outline.length)) {
    u.frames++;
    if (!used.length) {
      u.coreOnly++;
      if (passed) u.passedCoreOnly++;
    }
  }
}

export async function scoreGroups(questions: Question[], pairs: GroupPair[]) {
  const { turns, evidence, runs } = validateFrozen(questions, pairs, 'groups', ['inferred', 'labeled'], checkOffer);
  const inferred = await arm(questions, runs.map(p => p.first));
  const labeled = await arm(questions, runs.map(p => p.second));
  const offers = runs[0].second.flatMap(t => t.replies);
  const total = counts(), changed = counts(), changedExamples = counts(), addedExamples = counts();
  const byChange = { same: counts(), added: counts(), removed: counts(), swapped: counts(), noContext: counts() };
  const byFormat = { prose: counts(), 'prose+block': counts(), block: counts() };
  for (const [i, turn] of turns.entries()) {
    const before = evidence[i].capabilities;
    const after = offers[i].capabilities;
    const target = after.filter(g => observableGroups.has(g));
    const added = after.filter(g => !before.includes(g));
    const removed = before.some(g => !after.includes(g));
    const change = evidence[i].error === 'no context' ? 'noContext' :
      added.length ? (removed ? 'swapped' : 'added') : removed ? 'removed' : 'same';
    const expected = turn.ideal.format;
    const buckets = [total, byChange[change], byFormat[expected]];
    if (added.length || removed) {
      buckets.push(changed);
      if (expected !== 'prose') {
        buckets.push(changedExamples);
        if (added.some(g => observableGroups.has(g))) buckets.push(addedExamples);
      }
    }
    let passedA = true, passedB = true;
    for (const [j, run] of inferred.reports.entries()) {
      const left = run[i], right = labeled.reports[j][i];
      const a = score(turn, left), b = score(turn, right);
      passedA &&= a.passed;
      passedB &&= b.passed;
      for (const row of buckets) {
        row.attempts++;
        row.passed[outcome(a.passed, b.passed)]++;
        if (!a.format || !b.format) {
          row.unavailable++;
          continue;
        }
        if (a.format !== b.format) row.formatChanged++;
        row.correctFormat[outcome(a.format === expected, b.format === expected)]++;
        observe(row.inferred, left, a.passed, before, target, added);
        observe(row.labeled, right, b.passed, after, target, added);
      }
    }
    for (const row of buckets) {
      row.turns++;
      row.passedEveryRun[outcome(passedA, passedB)]++;
    }
  }
  return {
    inferred: inferred.summary, labeled: labeled.summary,
    total, byChange, byFormat, changed, changedExamples, addedExamples,
  };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const [questions, ...files] = process.argv.slice(2);
    if (!files.length || files.length % 2) throw Error();
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const pairs: GroupPair[] = [];
    for (let i = 0; i < files.length; i += 2)
      pairs.push({ inferred: read(files[i]), labeled: read(files[i + 1]) });
    console.log(JSON.stringify(await scoreGroups(read(questions), pairs), null, 2));
  } catch {
    console.error('Expected open labeled questions and matching pairs of inferred and labeled replay files.');
    process.exitCode = 1;
  }
}
