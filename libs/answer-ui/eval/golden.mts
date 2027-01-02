/**
 * Compare repeated runs against the same question export, including turns
 * never reached after a provider error. Read the packs for facts and design.
 *
 *   npx tsx eval/golden.mts questions.json described-1.json described-2.json
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import type { BlockReport, Probe, ReplyReport } from './describe.mts';
import type { Question } from './generate.mts';
import { domains, isHeld, loadMatrix, type MatrixTurn, type MetricCheck, type Thread } from './matrix.mts';

// The ideals describe needs. A different composition can meet them, so
// absent tags are review leads, never a verdict on the answer's meaning.
export const equivalents: Record<string, string[]> = {
  'number-line': ['numberline'],
  'fraction-strip': ['strip'],
  'new:histogram': ['distribution:histogram'],
  'new:box-plot': ['distribution:box'],
  'comparison-table': ['table'],
  'key-value-list': ['facts'],
  'number-field': ['input:number'],
  'text-field': ['input:text'],
  'bar-chart': ['chart:bar'],
  'line-chart': ['chart:line', 'plot'],
  'sequence-diagram': ['sequence'],
  'vector-diagram': ['vectors'],
  'flow-diagram': ['graph'],
  'tree-diagram': ['graph'],
  'segmented-control': ['choice'],
  'step-through': ['player', 'steps'],
  stepper: ['player', 'button', 'input:number'],
  slider: ['input:range', 'scrub'],
  diagram: ['svg', 'graph', 'vectors', 'sequence'],
  input: ['input:number', 'input:range', 'input:text', 'input:time'],
  checkbox: ['input:checkbox', 'steps'],
  checklist: ['steps', 'input:checkbox'],
  callout: ['note'],
};

export function contentOf(reply: ReplyReport) {
  const prose = reply.prose.replace(/\[interactive block \d+\]/g, '').trim();
  const format = reply.blocks.length ? (prose ? 'prose+block' : 'block') : 'prose';
  return { prose, format };
}

function completion(prose: string, prefix: string) {
  const sentence = prose.replace(/^["“]/u, '');
  if (!sentence.startsWith(prefix)) return prose;
  const tail = sentence.slice(prefix.length);
  return /^[\p{L}\p{N}]/u.test(tail) ? prose : tail;
}

const acceptedEdit = (p: Probe) => !p.refused && !p.now.some(line => line.startsWith('FAILED:'));

// Each expected result belongs to one specific edit of one unambiguous field.
// Never infer success from a prose requirement, a different block or a changed outline.
export function checkMetric(blocks: BlockReport[], check: MetricCheck) {
  const { control, from, to, metric, before, after } = check;
  const fields = blocks.flatMap(block => block.initial?.inputs
    .filter(input => input.label === control).map(input => ({ block, input })) ?? []);
  if (fields.length !== 1) return 'unavailable';
  const [{ block, input }] = fields;
  if (block.failure) return 'unavailable';
  if (input.value !== from) return 'incorrect';
  const initial = block.initial?.metrics.filter(m => m.label === metric);
  if (initial?.length !== 1) return 'unavailable';
  if (initial[0].text !== before) return 'incorrect';
  const edits = block.probes.filter(p => p.numericEdit?.control === control && p.numericEdit.to === to);
  const frame = edits[0]?.numericEdit?.after;
  if (edits.length !== 1 || !acceptedEdit(edits[0]) || !frame) return 'unavailable';
  const updated = frame.inputs.filter(i => i.label === control);
  const result = frame.metrics.filter(m => m.label === metric);
  if (updated.length !== 1 || result.length !== 1) return 'unavailable';
  return updated[0].value === to && result[0].text === after ? 'correct' : 'incorrect';
}

function checkMetrics(turn: MatrixTurn, reply?: ReplyReport) {
  const { metricChecks } = turn.ideal;
  if (!metricChecks?.length) return 'unscored';
  if (!reply || reply.error || reply.messageFailure) return 'unavailable';
  const results = metricChecks.map(check => checkMetric(reply.blocks, check));
  if (results.includes('incorrect')) return 'incorrect';
  return results.includes('unavailable') ? 'unavailable' : 'correct';
}

export function compareTurn(turn: MatrixTurn, reply?: ReplyReport): {
  failures: string[];
  review: string[];
  metricCheck: ReturnType<typeof checkMetrics>;
} {
  const metricCheck = checkMetrics(turn, reply);
  if (!reply || reply.error) return { failures: ['missing or failed reply'], review: [], metricCheck };
  if (reply.question !== turn.say) throw Error('Question changed between collection and scoring');
  if (reply.messageFailure) return { failures: [reply.messageFailure], review: [], metricCheck };
  const { blocks } = reply;
  const { prose, format } = contentOf(reply);
  const failures: string[] = [];
  if (format !== turn.ideal.format) failures.push('wrong format');
  if (!prose && !blocks.length) failures.push('empty reply');
  if (turn.ideal.exactText !== undefined && prose !== turn.ideal.exactText)
    failures.push('wrong value');
  const { maxWords, maxCharacters, completionPrefix } = turn.ideal;
  if (maxWords !== undefined) {
    const counted = completionPrefix ? completion(prose, completionPrefix) : prose;
    const words = counted.split(/\s+/u).filter((s) => /[\p{L}\p{N}]/u.test(s));
    if (completionPrefix && prose && !words.length) failures.push('missing completion');
    if (words.length > maxWords) failures.push('word limit exceeded');
  }
  if (maxCharacters !== undefined && Array.from(prose).length > maxCharacters)
    failures.push('character limit exceeded');
  if (reply.unparsedFence ?? /^\s*(?:```|~~~)[ \t]*(?:answer|threadplane)-ui-/m.test(prose))
    failures.push('unparsed fence');
  if (blocks.some((b) => b.failure || !b.outline.length)) failures.push('broken block');
  const probes = blocks.flatMap((b) => b.probes);
  const accepted = probes.filter(acceptedEdit);
  if (accepted.length !== probes.length) failures.push('failed edit');
  // Only older reports lack the full-frame comparison.
  if (turn.ideal.interactions.length && !accepted.some((p) => p.outputChanged ?? p.now.length > 0))
    failures.push('no observed change');
  if (metricCheck === 'incorrect') failures.push('wrong metric value');
  // A missing block already fails format and interaction. Keep that distinct
  // from a block whose numeric example could not be checked.
  if (metricCheck === 'unavailable' && blocks.length) failures.push('missing metric evidence');
  const parts = new Set(blocks.flatMap((b) => Object.keys(b.parts)));
  const review = new Set<string>();
  for (const { kind } of turn.ideal.elements) {
    if (kind === 'text' && prose) continue;
    if (kind === 'code' && reply.codeSamples) continue;
    // A checklist includes its own live completion count.
    if (kind === 'metric' && parts.has('steps') && blocks.some((b) =>
      b.outline.some((line) => /\b\d+ of \d+ done\b/.test(line)))) continue;
    if (!(equivalents[kind] ?? [kind]).some((tag) => parts.has(tag))) review.add(kind);
  }
  return { failures, review: [...review], metricCheck };
}

export function compareRuns(questions: Question[], runs: ReplyReport[][]) {
  if (!questions.length || !runs.length) throw Error('Expected questions and at least one run');
  const threads = new Map(loadMatrix().map((t) => [t.id, t]));
  const expected = new Map<string, MatrixTurn & Pick<Thread, 'domain'>>();
  let held = false;
  for (const q of questions) {
    const t = threads.get(q.id);
    if (!t || expected.has(q.id + '.1') || q.domain !== t.domain ||
      t.turns.length !== q.turns.length || t.turns.some((r, i) => r.say !== q.turns[i]))
      throw Error('Unknown, repeated or changed thread in the export');
    held ||= isHeld(q.id);
    t.turns.forEach((turn, i) => expected.set(q.id + '.' + (i + 1), { ...turn, domain: t.domain }));
  }
  const conditions = new Set(runs.flatMap(run => run.map(r => r.diagnostic)));
  const digests = new Set(runs.flatMap(run => run.map(r => r.instructionDigest)).filter(Boolean));
  if (digests.size > 1) throw Error('Compare one instruction snapshot and policy at a time');
  const [instructionDigest] = digests;
  const [diagnostic] = conditions;
  if (conditions.size > 1 || (diagnostic !== undefined &&
      (held || !['replay', 'routed', 'format', 'capabilities'].includes(diagnostic))))
    throw Error('Compare one open diagnostic condition at a time, separately from ordinary answers');
  const scores = runs.map((run) => {
    const got = new Map<string, ReplyReport>();
    for (const reply of run) {
      const key = reply.id + '.' + reply.turn;
      if (!expected.has(key) || got.has(key)) throw Error('Unexpected or duplicate reply');
      got.set(key, reply);
    }
    const coverage = { answered: 0, missing: 0, errors: 0, rejected: 0, empty: 0 };
    const stages = { first: { turns: 0, passed: 0 }, followup: { turns: 0, passed: 0 } };
    const interactions = { expected: 0, changed: 0, noBlock: 0, unchangedBlock: 0, unavailable: 0 };
    const metricChecks = { correct: 0, incorrect: 0, unavailable: 0, unscored: 0 };
    const proseOrder = { checked: 0, afterOnly: 0 };
    const formats: string[] = [];
    let answersInCode = 0;
    const decisions: (string | undefined)[] = [];
    const rows = Array.from(expected, ([key, turn]) => {
      const reply = got.get(key);
      const { failures, review, metricCheck } = compareTurn(turn, reply);
      metricChecks[metricCheck]++;
      const stage = key.endsWith('.1') ? stages.first : stages.followup;
      stage.turns++;
      if (!failures.length) stage.passed++;
      if (!reply) coverage.missing++;
      else if (reply.error) coverage.errors++;
      else if (reply.messageFailure) {
        coverage.rejected++;
        // A free-form rejection must never become a key in a held report.
        if (held && reply.messageFailure !== 'message too large') failures[0] = 'message rejected';
      } else if (failures.includes('empty reply')) coverage.empty++;
      else coverage.answered++;

      // Empty and interrupted replies are coverage failures, not format choices.
      const received = !reply || reply.error || reply.messageFailure || failures.includes('empty reply')
        ? undefined : contentOf(reply).format;
      decisions.push(received);
      // Order is diagnostic only. Older reports omitted the position of the first block.
      if (turn.ideal.format === 'prose+block' && received === 'prose+block' &&
          typeof reply?.proseBeforeBlock === 'boolean') {
        proseOrder.checked++;
        if (!reply.proseBeforeBlock) proseOrder.afterOnly++;
      }
      if (failures.includes('wrong format') && reply && !reply.messageFailure)
        formats.push(turn.ideal.format + ' → ' + (received ?? 'empty'));
      if (reply?.answerInCode && received === 'prose' && turn.ideal.format !== 'prose')
        answersInCode++;
      // Count each interactive turn once. A missing block can explain two failures.
      if (turn.ideal.interactions.length) {
        interactions.expected++;
        if (!reply || reply.error || reply.messageFailure) interactions.unavailable++;
        else if (!reply.blocks.length) interactions.noBlock++;
        else if (failures.includes('no observed change')) interactions.unchangedBlock++;
        else interactions.changed++;
      }
      return { key, failures, review, metricCheck };
    });
    return { rows, coverage, stages, interactions, metricChecks, proseOrder, formats, decisions, answersInCode };
  });
  const tally = (items: string[]) => {
    const counts = new Map<string, number>();
    for (const name of items) counts.set(name, (counts.get(name) ?? 0) + 1);
    return Object.fromEntries(counts);
  };
  const repeated: string[] = [];
  const bucket = () => ({ compared: 0, repeatedMisses: 0, matchedPrevious: 0 });
  const formatHistory = { first: bucket(), sameTarget: bucket(), changedTarget: bucket() };
  function breakdown<T>() {
    const group = (): Record<string, T> => ({});
    return { byDomain: group(), byStage: group(), byInteraction: group(), byPrevious: group() };
  }
  const mixedOmissions = breakdown<{ compared: number; proseEveryRun: number }>();
  const unwantedBlocks = breakdown<{ compared: number; blockEveryRun: number }>();
  let correct = 0, varied = 0, unavailable = 0;
  const turns = Array.from(expected.values());
  // A missing block can fail the interaction check solely because of the
  // format choice. Count an execution failure only if there was a block
  // to exercise. Combine evidence across runs without counting a turn twice.
  const outcomes = { passed: 0, formatOnly: 0, generationOnly: 0, both: 0, unavailable: 0, conflictingTarget: 0 };
  const failedThreads = new Set<string>();
  for (const [i, { ideal }] of turns.entries()) {
    const failures = scores.flatMap(s => s.rows[i].failures);
    if (!failures.length) {
      outcomes.passed++;
      continue;
    }
    failedThreads.add(scores[0].rows[i].key.split('.')[0]);
    if (ideal.format === 'prose' && ideal.interactions.length) outcomes.conflictingTarget++;
    else if (scores.some(s => s.decisions[i] === undefined)) outcomes.unavailable++;
    else {
      const format = failures.includes('wrong format');
      const generation = scores.some(s => s.rows[i].failures.some(failure =>
        failure !== 'wrong format' && (failure !== 'no observed change' || s.decisions[i] !== 'prose')
      ));
      if (format && generation) outcomes.both++;
      else if (format) outcomes.formatOnly++;
      else outcomes.generationOnly++;
    }
  }
  if (scores.length > 1) {
    for (const [i, turn] of turns.entries()) {
      const first = scores[0].decisions[i];
      if (scores.some((s) => s.decisions[i] === undefined)) {
        unavailable++;
        continue;
      }
      const start = scores[0].rows[i].key.endsWith('.1');
      // Include every comparable target, even when the surrounding prose varies.
      // Only fixed categories enter these counts, never prompts or reply text.
      if (turn.ideal.format !== 'block') {
        const mixed = turn.ideal.format === 'prose+block';
        const missed = mixed
          ? scores.every((s) => s.decisions[i] === 'prose')
          : scores.every((s) => s.decisions[i] !== 'prose');
        const count = (key: keyof typeof mixedOmissions, category: string) => {
          if (mixed) {
            const totals = mixedOmissions[key][category] ??= { compared: 0, proseEveryRun: 0 };
            totals.compared++;
            if (missed) totals.proseEveryRun++;
          } else {
            const totals = unwantedBlocks[key][category] ??= { compared: 0, blockEveryRun: 0 };
            totals.compared++;
            if (missed) totals.blockEveryRun++;
          }
        };
        count('byDomain', domains.includes(turn.domain) ? turn.domain : 'other');
        count('byStage', start ? 'first' : 'followup');
        count('byInteraction', turn.ideal.interactions.length ? 'required' : 'none');
        if (!start && !diagnostic) {
          const previous = scores.map((s) => s.decisions[i - 1]);
          count('byPrevious', previous.includes(undefined) ? 'unavailable'
            : previous.every((p) => p === previous[0]) ? previous[0] ?? 'unavailable' : 'varied');
        }
      }
      const stage = start ? formatHistory.first
        : turn.ideal.format === turns[i - 1].ideal.format ? formatHistory.sameTarget
        : formatHistory.changedTarget;
      stage.compared++;
      if (scores.some((s) => s.decisions[i] !== first)) varied++;
      else if (first !== turn.ideal.format) {
        repeated.push(turn.ideal.format + ' → ' + first);
        stage.repeatedMisses++;
        // Count only matches to the actual previous answer in every run.
        if (!diagnostic && !start && scores.every((s) => s.decisions[i - 1] === first)) stage.matchedPrevious++;
      } else correct++;
    }
  }
  return {
    turns: expected.size,
    // A dashboard must not compare unrelated panels with the same turn count.
    panel: createHash('sha256').update(JSON.stringify([...expected].sort(([a], [b]) => a.localeCompare(b)))).digest('hex'),
    ...(instructionDigest && { instructionDigest }),
    ...(diagnostic && { diagnostic }),
    // Legacy copy actions can ask for a visible block change on a prose-only turn.
    proseWithInteraction: turns.filter(({ ideal }) =>
      ideal.format === 'prose' && ideal.interactions.length > 0).length,
    passedEveryRun: outcomes.passed,
    // Each diagnostic turn sees a frozen predecessor, not the newly generated
    // one. Neither thread success nor previous-reply effects can be inferred.
    ...(!diagnostic && { threads: { total: questions.length, passedEveryRun: questions.length - failedThreads.size } }),
    outcomes,
    ...(scores.length > 1
      ? {
          formatConsistency: { correct, varied, unavailable, repeatedMisses: tally(repeated) },
          ...(!diagnostic && { formatHistory }), mixedOmissions, unwantedBlocks,
        }
      : {}),
    runs: scores.map(({ rows, coverage, stages, interactions, metricChecks, proseOrder, formats, answersInCode }) => ({
      passed: rows.filter((r) => !r.failures.length).length,
      coverage, stages, interactions, metricChecks, proseOrder,
      formatMisses: tally(formats),
      answersInCode,
      failures: tally(rows.flatMap((r) => r.failures)),
      kindsToReview: tally(rows.flatMap((r) => r.review)),
      ...(held ? {} : { details: rows.filter((r) => r.failures.length || r.review.length) }),
    })),
  };
}

export function passesStrict(result: ReturnType<typeof compareRuns>) {
  return result.turns > 0 && result.passedEveryRun === result.turns;
}

if (import.meta.main) {
  const { values, positionals: [questions, ...runs] } = parseArgs({
    allowPositionals: true,
    options: { strict: { type: 'boolean' } },
  });
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  const result = compareRuns(read(questions), runs.map(read));
  console.log(JSON.stringify(result, null, 2));
  if (values.strict && !passesStrict(result)) process.exitCode = 1;
}
