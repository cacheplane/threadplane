import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { generate, jsxInstructions, model, safeError } from '../server/openai';
import { prompts, freshPrompts } from './questions';
import { profile, repairPrompt } from '../server/profile';
import { measure } from './experiment-score';
import { createRuntime } from '../src/runtime';
import { outputWarning } from '../src/output-review';
import { reviewSamples } from './review';
import { instructions, reviewAnswer } from '../server/review';
import { validatedReview, reviewFeedback, reviewRequest } from '../src/review';

const root = resolve('../../output/playwright');
mkdirSync(root, { recursive: true });
const phase = process.env.EXPERIMENT_PHASE;
if (!phase || !['first', 'repair', 'score', 'review'].includes(phase))
  throw Error('Choose EXPERIMENT_PHASE=first, score, review or repair');
if (phase !== 'first' && !process.env.EXPERIMENT_DIR)
  throw Error('Supply EXPERIMENT_DIR');
const out = process.env.EXPERIMENT_DIR || mkdtempSync(root + '/contract-');
console.log('Results:', out);
const mode = process.env.EXPERIMENT_PROFILE;
if (mode && mode !== 'pilot' && mode !== 'current' && mode !== 'check')
  throw Error('Unknown profile');
if (phase === 'review' && !mode)
  throw Error('Set EXPERIMENT_PROFILE for review');
const arms = mode ? ['current'] : ['original', 'expanded', 'typed', 'both'];
const tasks =
  mode === 'current' || mode === 'check'
    ? { ...prompts, ...freshPrompts }
    : prompts;
const jobs = (mode === 'pilot' || mode === 'check' ? [1] : [1, 2, 3]).flatMap(
  (round) =>
    Object.entries(tasks).flatMap(([task, prompt], j) =>
      arms.map((_, i) => {
        const arm = arms[(i + j + round - 1) % arms.length];
        const typed = arm === 'typed' || arm === 'both';
        const expanded =
          arm === 'expanded' || arm === 'both' || arm === 'current';
        return {
          id: task + '-' + round + '-' + arm,
          arm,
          round,
          task,
          prompt,
          typed,
          expanded,
        };
      })
    )
);

const ids = process.env.REVIEW_IDS?.split(',');
if (
  ids &&
  ((phase !== 'review' && phase !== 'repair') ||
    ids.some((id) => !jobs.some((job) => job.id === id)))
)
  throw Error('Unknown review selection');
const engineForReview = phase === 'review' ? await createRuntime() : undefined;
async function review(job: (typeof jobs)[number]) {
  if (!engineForReview || (ids && !ids.includes(job.id))) return;
  const base =
    out + '/' + job.id + (process.env.REVIEW_REPAIRS === '1' ? '.repair' : '');
  if (!existsSync(base + '.json')) {
    if (process.env.REVIEW_REPAIRS === '1') return;
    throw Error('Missing sample ' + base);
  }
  const sample = JSON.parse(readFileSync(base + '.json', 'utf8'));
  if (
    sample.id !== job.id ||
    sample.prompt !== job.prompt ||
    sample.model !== model
  )
    throw Error('Unexpected sample');
  const path = base + '.review.json';
  if (existsSync(path) || existsSync(path + '.started')) return;
  const result = measure(engineForReview, sample, job.expanded, true);
  const request = reviewSamples(job.prompt, result);
  if (!request) {
    console.log(job.id, 'skipped', result.failure ?? 'no text');
    return;
  }
  writeFileSync(path + '.started', '', { flag: 'wx' });
  try {
    const finding = await reviewAnswer(
      request,
      AbortSignal.timeout(45000),
      '../../.env'
    );
    writeFileSync(
      path,
      JSON.stringify({ model, instructions, request, finding }, null, 2),
      {
        flag: 'wx',
      }
    );
    console.log(job.id, finding.verdict, finding.reason);
  } catch (error) {
    const message = safeError(error);
    if (/key|quota|cannot access/.test(message)) throw Error(message);
    console.warn(job.id, 'review unavailable', message);
  }
}

async function collect(job: (typeof jobs)[number]) {
  if (phase === 'review') return review(job);
  if (ids && !ids.includes(job.id)) return;
  const base = out + '/' + job.id;
  const repair = phase === 'repair';
  const path = base + (repair ? '.repair' : '') + '.json';
  const contract = mode ? profile : jsxInstructions(job.typed, job.expanded);
  if (existsSync(path)) {
    const saved = JSON.parse(readFileSync(path, 'utf8'));
    if (
      saved.model !== model ||
      saved.contract !== contract ||
      saved.prompt !== job.prompt
    )
      throw Error(
        'Cannot resume with different prompts or model. Start a new collection.'
      );
    return;
  }
  if (existsSync(path + '.started')) {
    // A previous process exited during a request. Count the lost attempt,
    // without issuing it again or fabricating output.
    writeFileSync(
      path,
      JSON.stringify({
        ...job,
        model,
        contract,
        completed: false,
        deltas: [],
        interrupted: true,
      }),
      { flag: 'wx' }
    );
    return;
  }
  let input = job.prompt;
  if (repair) {
    const first = JSON.parse(readFileSync(base + '.json', 'utf8'));
    if (
      first.contract !== contract ||
      first.prompt !== input ||
      first.model !== model
    )
      throw Error('Mismatched first run');
    const result = JSON.parse(readFileSync(base + '.score.json', 'utf8'));
    if (result.failure === 'provider' || result.interrupted) return;
    let diagnostic = result.diagnostic;
    if (!result.failure) {
      if (mode !== 'check' || !ids || !existsSync(base + '.review.json'))
        return;
      const saved = JSON.parse(readFileSync(base + '.review.json', 'utf8'));
      const request = reviewRequest.parse(saved.request);
      if (request.prompt !== input || saved.model !== model)
        throw Error('Mismatched review');
      const finding = validatedReview(request, saved.finding);
      if (finding.verdict !== 'issue') return;
      diagnostic = reviewFeedback(request, finding);
    }
    input = mode
      ? repairPrompt(input, first.deltas.join(''), diagnostic)
      : input +
        '\nYour previous JSX failed validation. Return one complete corrected replacement. Preserve the original task. Diagnostic: ' +
        diagnostic +
        '\nPrevious JSX:\n' +
        first.deltas.join('');
  }
  // A failed transport must never cause a second paid attempt on resume.
  writeFileSync(path + '.started', '', { flag: 'wx' });
  const deltas: string[] = [];
  let completed = false,
    usage;
  const start = performance.now();
  try {
    const stream = await generate(
      input,
      AbortSignal.timeout(45000),
      '../../.env',
      true,
      true,
      contract
    );
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') deltas.push(event.delta);
      if (
        event.type === 'response.completed' ||
        event.type === 'response.incomplete'
      ) {
        usage = event.response.usage;
        completed = event.type === 'response.completed';
      }
    }
  } catch (e) {
    const message = safeError(e);
    if (/key|quota|cannot access/.test(message)) throw Error(message);
    console.warn(job.id, message);
    completed = false;
  }
  const ms = Math.round(performance.now() - start);
  writeFileSync(
    path,
    JSON.stringify({
      ...job,
      model,
      contract,
      input,
      deltas,
      completed,
      usage,
      ms,
    }),
    { flag: 'wx' }
  );
  console.log(
    job.id,
    phase,
    completed ? 'received' : 'incomplete',
    ms + 'ms',
    usage?.output_tokens
  );
}
async function worker() {
  while (jobs.length) {
    const job = jobs.shift();
    if (job) await collect(job);
  }
}
if (phase === 'score') {
  const engine = await createRuntime();
  const audit: {
    id: string;
    attempt: string;
    execution: string;
    limits: string;
    review: string;
    evidence?: string;
    reason?: string;
  }[] = [];
  const totals = Object.fromEntries(
    arms.map((arm) => [
      arm,
      {
        attempts: 0,
        compiled: 0,
        installed: 0,
        passed: 0,
        changed: 0,
        repairs: 0,
        recovered: 0,
        final: 0,
        checkedAtLimits: 0,
        flagged: 0,
        originalCompiler: 0,
        expandedCompiler: 0,
      },
    ])
  );
  for (const job of jobs) {
    const counts = totals[job.arm];
    let passed = false;
    for (const suffix of ['', '.repair']) {
      const base = out + '/' + job.id + suffix;
      if (suffix && !existsSync(base + '.json')) continue;
      const sample = JSON.parse(readFileSync(base + '.json', 'utf8'));
      if (
        sample.id !== job.id ||
        sample.prompt !== job.prompt ||
        sample.expanded !== job.expanded ||
        sample.typed !== job.typed
      )
        throw Error('Unexpected sample ' + base);
      const score = measure(engine, sample);
      const other = measure(engine, sample, !job.expanded);
      const pass = !score.failure;
      const limits =
        mode && pass ? measure(engine, sample, job.expanded, true) : undefined;
      const warnings = new Set<string>();
      if (limits) {
        if (limits.failure) warnings.add('Invalid interaction at range limit');
        if (!limits.changes?.length) warnings.add('No observable change');
        for (const frame of [
          limits.initial,
          ...(limits.changes ?? []).map((c) => c.frame),
        ]) {
          const warning = frame && outputWarning(frame);
          if (warning) warnings.add(warning);
        }
        if (!passed) {
          counts.checkedAtLimits++;
          if (warnings.size) counts.flagged++;
        }
      }
      if (mode) {
        const path = base + '.review.json';
        const saved = existsSync(path)
          ? JSON.parse(readFileSync(path, 'utf8'))
          : undefined;
        const request = limits && reviewSamples(job.prompt, limits);
        const finding =
          saved &&
          request &&
          saved.model === model &&
          JSON.stringify(request) === JSON.stringify(saved.request)
            ? validatedReview(request, saved.finding)
            : undefined;
        audit.push({
          id: job.id,
          attempt: suffix ? 'repair' : 'first',
          execution: score.failure ?? 'passed',
          limits: !limits
            ? 'skipped'
            : limits.failure
            ? 'failed'
            : warnings.size
            ? 'warning'
            : 'passed',
          review:
            finding?.verdict ??
            (saved
              ? 'stale'
              : existsSync(path + '.started')
              ? 'unavailable'
              : 'unchecked'),
          evidence: finding?.quote || undefined,
          reason: finding?.reason,
        });
      }
      if (suffix) {
        counts.repairs++;
        if (!passed && pass) counts.recovered++;
      } else {
        counts.attempts++;
        if (sample.completed && score.failure !== 'compile') counts.compiled++;
        if (pass || score.failure === 'interaction') counts.installed++;
        if (pass) counts.passed++;
        if (pass && score.changes?.length) counts.changed++;
        if (!(job.expanded ? other : score).failure) counts.originalCompiler++;
        if (!(job.expanded ? score : other).failure) counts.expandedCompiler++;
      }
      if (!passed && pass) counts.final++;
      passed ||= pass;
      writeFileSync(
        base + '.score.json',
        JSON.stringify({
          ...score,
          opposite: other.failure,
          limits: limits && {
            tested: limits.tested,
            diagnostic: limits.diagnostic,
            warnings: [...warnings],
          },
        })
      );
      console.log(
        job.id + suffix,
        score.failure ?? (score.changes?.length ? 'changed' : 'static'),
        other.failure ?? 'ok'
      );
    }
  }
  console.table(totals);
  if (mode)
    writeFileSync(out + '/review-summary.json', JSON.stringify(audit, null, 2));
  writeFileSync(out + '/totals.json', JSON.stringify(totals, null, 2));
} else await Promise.all([worker(), worker(), worker()]);
