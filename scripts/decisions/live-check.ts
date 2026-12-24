// Hand-run live check of `decide` against the real System One decision model.
//
// Run it after changing how questions are compiled, how conversation state is
// built, or the classifier package versions (@langchain/typesafe,
// langchain-typesafe). It is the only script that calls the real service, so
// it is not part of CI or any nx target.
//
// It packs the built @threadplane/middleware into the same temporary consumer
// as scripts/react-parity/verify-middleware-decisions.ts, starts aimock in
// record mode (decision requests are forwarded to the real endpoint), and runs
// every case of fixtures/decisions/records.json through JavaScript `decide`
// and Python `decide` and `adecide`. For each case tagged `"clear": true` all
// three answers must agree: yes/no on the same side of 0.5, the same chosen
// option, the same nearest score level, and probabilities within 0.15 (scores
// within 0.15 per level step); the outcome status must match and never be
// `failed`. Cases tagged `"clear": false` are printed and must not fail.
// Only when every check passes is the recording written to
// fixtures/decisions/systemone/decisions/recorded.json, which the CI verifier
// replays.
//
// Requires TYPESAFE_API_KEY. Read only that variable from the main checkout's
// .env, inline on the command:
//
//   TYPESAFE_API_KEY="$(grep '^TYPESAFE_API_KEY=' <main checkout>/.env | cut -d= -f2-)" \
//     node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/decisions/live-check.ts
//
// Expects a prior build: npx nx run-many -t build --projects=middleware --configuration=production
// One run makes about 12 requests (4 cases x 3 calls).
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { startAimock } from '../../libs/e2e-harness/src/aimock-runner';
// eslint-disable-next-line @nx/enforce-module-boundaries
import type { DecisionFixture } from '../../libs/e2e-harness/src/decision-mount';
import {
  prepareDecisionsConsumer,
  recordsPath,
  runDecisionRunners,
  type DecisionRecordLike,
  type RecordCase,
  type RunnerLine,
} from '../react-parity/verify-middleware-decisions';

export interface LiveCase extends RecordCase {
  readonly clear: boolean;
  readonly definition: { readonly questions: Record<string, { readonly type: string; readonly levels?: readonly string[] }> };
}

export interface LiveCheckOptions {
  /** Where decision requests are forwarded. Default: the real endpoint. */
  readonly upstream?: string;
  /** Where the recording is written. Default: fixtures/decisions/systemone/decisions/recorded.json. */
  readonly outFile?: string;
}

const root = realpathSync(resolve(process.cwd()));
const DEFAULT_OUT = join(root, 'fixtures/decisions/systemone/decisions/recorded.json');
/** Largest allowed difference between two probabilities of one answer. */
const TOLERANCE = 0.15;
/**
 * Response fields that could identify an account, a person or a bill. They
 * are dropped from the recording; replay needs none of them.
 */
const IDENTIFYING_KEY = /account|org|user|customer|tenant|workspace|project|owner|email|billing|cost|price|credit|invoice|api_?key|key_?id|secret|token(?!s$)/i;

type Plain = Record<string, unknown>;
const RUNNERS = ['JavaScript', 'Python decide', 'Python adecide'] as const;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isObject(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function maxPairwise(values: readonly number[]): number {
  let max = 0;
  for (const a of values) for (const b of values) max = Math.max(max, Math.abs(a - b));
  return max;
}

const fmt = (n: unknown): string => (typeof n === 'number' ? n.toFixed(3) : '-');

export interface Row {
  readonly caseName: string;
  readonly question: string;
  readonly values: readonly string[];
  readonly difference: string;
  readonly pass: boolean;
}

/** Compares one question's three answers; returns its table row and any violations. */
function compareQuestion(
  testCase: LiveCase,
  id: string,
  records: readonly DecisionRecordLike[]
): { row: Row; violations: string[] } {
  const question = testCase.definition.questions[id];
  const answers = records.map((r) => (isObject(r['answers']) ? (r['answers'] as Plain)[id] : undefined) as Plain | undefined);
  const violations: string[] = [];
  const where = `case "${testCase.name}", question "${id}"`;
  let values: string[];
  let difference = 0;
  if (answers.some((a) => !isObject(a))) {
    values = answers.map((a) => (isObject(a) ? JSON.stringify(a['type']) : 'none'));
    if (testCase.clear) violations.push(`${where}: a runner recorded no answer`);
  } else if (question.type === 'yesNo') {
    const ps = answers.map((a) => a!['probability']);
    values = ps.map(fmt);
    if (!ps.every(isFiniteNumber)) {
      if (testCase.clear) violations.push(`${where}: a runner recorded no finite probability`);
    } else {
      difference = maxPairwise(ps);
      if (testCase.clear) {
        if (new Set(ps.map((p) => p > 0.5)).size > 1) violations.push(`${where}: yes/no answers sit on both sides of 0.5`);
        if (difference > TOLERANCE) violations.push(`${where}: probabilities differ by ${fmt(difference)} (> ${TOLERANCE})`);
      }
    }
  } else if (question.type === 'choice') {
    const choices = answers.map((a) => a!['choice']);
    const probabilities = answers.map((a) => (isObject(a!['probabilities']) ? a!['probabilities'] : {}) as Plain);
    values = choices.map((c, i) => `${typeof c === 'string' ? c : '-'} ${fmt(typeof c === 'string' ? probabilities[i][c] : undefined)}`);
    const options = [...new Set(probabilities.flatMap((p) => Object.keys(p)))];
    const finite = options.length > 0 && probabilities.every((p) => options.every((o) => isFiniteNumber(p[o])));
    if (!choices.every((c) => typeof c === 'string' && c !== '') || !finite) {
      if (testCase.clear) violations.push(`${where}: a runner recorded no chosen option or a non-finite probability`);
    } else {
      for (const option of options) difference = Math.max(difference, maxPairwise(probabilities.map((p) => p[option] as number)));
      if (testCase.clear) {
        if (new Set(choices).size > 1) violations.push(`${where}: runners chose different options`);
        if (difference > TOLERANCE) violations.push(`${where}: an option's probabilities differ by ${fmt(difference)} (> ${TOLERANCE})`);
      }
    }
  } else {
    const scores = answers.map((a) => a!['score']);
    values = scores.map(fmt);
    const limit = TOLERANCE * ((question.levels?.length ?? 2) - 1);
    if (!scores.every(isFiniteNumber)) {
      if (testCase.clear) violations.push(`${where}: a runner recorded no finite score`);
    } else {
      difference = maxPairwise(scores);
      if (testCase.clear) {
        if (new Set(scores.map((n) => Math.round(n))).size > 1) violations.push(`${where}: scores round to different levels`);
        if (difference > limit) violations.push(`${where}: scores differ by ${fmt(difference)} (> ${fmt(limit)})`);
      }
    }
  }
  return {
    row: { caseName: testCase.name, question: id, values, difference: fmt(difference), pass: violations.length === 0 },
    violations,
  };
}

function compareCase(testCase: LiveCase, line: { js?: RunnerLine; py?: RunnerLine }): { rows: Row[]; violations: string[] } {
  const records = [line.js?.record, line.py?.record, line.py?.asyncRecord];
  if (records.some((r) => !r)) return { rows: [], violations: [`case "${testCase.name}": a runner printed no record`] };
  const present = records as DecisionRecordLike[];
  const violations: string[] = [];
  present.forEach((record, i) => {
    if (record.outcome.status === 'failed') {
      violations.push(`case "${testCase.name}": ${RUNNERS[i]} outcome is failed (${record.outcome.reason ?? 'no reason'})`);
    }
  });
  if (testCase.clear && new Set(present.map((r) => r.outcome.status)).size > 1) {
    violations.push(`case "${testCase.name}": outcome status differs (${present.map((r) => r.outcome.status).join(', ')})`);
  }
  const rows: Row[] = [];
  for (const id of Object.keys(testCase.definition.questions)) {
    const compared = compareQuestion(testCase, id, present);
    rows.push(compared.row);
    violations.push(...compared.violations);
  }
  return { rows, violations };
}

/**
 * Compares the three runners' live records for every case. Pure: records in,
 * table rows and violations out. Zero cases, or zero cases tagged clear, is a
 * violation, so the check can never pass vacuously.
 */
export function compareLive(
  cases: readonly LiveCase[],
  js: ReadonlyMap<string, RunnerLine>,
  py: ReadonlyMap<string, RunnerLine>
): { rows: Row[]; violations: string[] } {
  const rows: Row[] = [];
  const violations: string[] = [];
  if (cases.length === 0) violations.push('fixtures/decisions/records.json has no cases');
  else if (!cases.some((c) => c.clear === true)) violations.push('no case is tagged "clear": true, so nothing is compared');
  for (const testCase of cases) {
    const compared = compareCase(testCase, { js: js.get(testCase.name), py: py.get(testCase.name) });
    rows.push(...compared.rows);
    violations.push(...compared.violations);
  }
  return { rows, violations };
}

/**
 * Reads the key and removes it from `env`, so children spawned later (npm,
 * tar, tsc) do not inherit it; only the runners receive it, explicitly.
 */
export function takeApiKey(env: NodeJS.ProcessEnv): string | undefined {
  const key = env['TYPESAFE_API_KEY'];
  delete env['TYPESAFE_API_KEY'];
  return key || undefined;
}

/** Writes beside the destination, then renames, so a reader never sees a partial file. */
function writeAtomically(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporaryFile = `${file}.tmp`;
  try {
    writeFileSync(temporaryFile, text);
    renameSync(temporaryFile, file);
  } catch (error) {
    rmSync(temporaryFile, { force: true });
    throw error;
  }
}

function printTable(rows: readonly Row[]): void {
  const header = ['case', 'question', ...RUNNERS, 'largest difference', 'result'];
  const body = rows.map((r) => [r.caseName, r.question, ...r.values, r.difference, r.pass ? 'pass' : 'FAIL']);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((cells) => cells[i].length)));
  const print = (cells: readonly string[]) => console.log(cells.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd());
  print(header);
  print(widths.map((w) => '-'.repeat(w)));
  body.forEach(print);
}

/** Drops identifying fields anywhere in a response body; returns the dropped paths. */
function stripIdentifying(value: unknown, path: string, dropped: string[]): unknown {
  if (Array.isArray(value)) return value.map((item, i) => stripIdentifying(item, `${path}[${i}]`, dropped));
  if (!isObject(value)) return value;
  const out: Plain = {};
  for (const [key, child] of Object.entries(value)) {
    // Answer and option ids come from the questions, never from the account.
    if (path !== 'answers' && !path.endsWith('.probabilities') && IDENTIFYING_KEY.test(key)) {
      dropped.push(`${path ? `${path}.` : ''}${key}`);
      continue;
    }
    out[key] = stripIdentifying(child, path ? `${path}.${key}` : key, dropped);
  }
  return out;
}

/** Top-level and per-answer keys of the recorded bodies, for review. */
function keyInventory(entries: readonly DecisionFixture[]): { top: string[]; answer: string[]; usage: string[] } {
  const top = new Set<string>();
  const answer = new Set<string>();
  const usage = new Set<string>();
  for (const entry of entries) {
    const body = entry.response.body as Plain;
    Object.keys(body).forEach((k) => top.add(k));
    if (isObject(body['answers'])) {
      for (const a of Object.values(body['answers'])) if (isObject(a)) Object.keys(a).forEach((k) => answer.add(k));
    }
    if (isObject(body['usage'])) Object.keys(body['usage']).forEach((k) => usage.add(k));
  }
  return { top: [...top].sort(), answer: [...answer].sort(), usage: [...usage].sort() };
}

/**
 * One stored entry per case, in case order, with identifying fields dropped.
 * A case with no entry, or an entry that matches no case, means the
 * languages sent different requests.
 */
function orderRecording(
  cases: readonly LiveCase[],
  recorded: readonly DecisionFixture[]
): { entries: DecisionFixture[]; dropped: string[]; violations: string[] } {
  const violations: string[] = [];
  const dropped: string[] = [];
  const entries: DecisionFixture[] = [];
  const used = new Set<DecisionFixture>();
  for (const testCase of cases) {
    const ids = Object.keys(testCase.definition.questions).sort();
    const matches = recorded.filter(
      (f) => isDeepStrictEqual([...f.match.questionIds].sort(), ids) && isDeepStrictEqual(f.match.state, testCase.input)
    );
    if (matches.length !== 1) {
      violations.push(`case "${testCase.name}": ${matches.length} recorded entries match its input (expected 1)`);
      continue;
    }
    const [entry] = matches;
    used.add(entry);
    entries.push({
      match: { questionIds: ids, state: entry.match.state },
      response: { ...entry.response, body: stripIdentifying(entry.response.body, '', dropped) },
    });
  }
  const strays = recorded.filter((f) => !used.has(f)).length;
  if (strays) violations.push(`${strays} recorded entr${strays === 1 ? 'y matches' : 'ies match'} no case input: the languages sent different requests`);
  return { entries, dropped: [...new Set(dropped)], violations };
}

export async function liveCheck(options: LiveCheckOptions = {}): Promise<number> {
  const apiKey = takeApiKey(process.env);
  if (!apiKey) {
    console.error(
      'TYPESAFE_API_KEY is not set. Supply it inline from the main checkout\'s .env:\n' +
        '  TYPESAFE_API_KEY="$(grep \'^TYPESAFE_API_KEY=\' <main checkout>/.env | cut -d= -f2-)" ' +
        'node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/decisions/live-check.ts'
    );
    return 1;
  }
  const redact = (text: string): string => text.split(apiKey).join('[redacted]');
  const cases = (JSON.parse(readFileSync(recordsPath, 'utf8')) as { cases: LiveCase[] }).cases;
  const untagged = cases.filter((c) => typeof c.clear !== 'boolean').map((c) => `"${c.name}"`);
  if (untagged.length) {
    console.error(`Every case in fixtures/decisions/records.json needs "clear": true | false; missing on ${untagged.join(', ')}`);
    return 1;
  }

  const { temporary, consumer } = await prepareDecisionsConsumer();
  let server: Awaited<ReturnType<typeof startAimock>> | undefined;
  try {
    const recordDir = join(temporary, 'recording');
    server = await startAimock({ mode: 'record', recordDir, decisionUpstream: options.upstream });
    let outputs: Awaited<ReturnType<typeof runDecisionRunners>>;
    try {
      outputs = await runDecisionRunners(consumer, { apiKey, baseUrl: server.url });
    } catch (error) {
      console.error(redact(error instanceof Error ? error.message : String(error)));
      return 1;
    }

    const { rows, violations } = compareLive(cases, outputs.js, outputs.py);
    console.log(`Live answers for ${cases.length} cases (${cases.filter((c) => c.clear).length} tagged clear):`);
    printTable(rows);

    const recordFile = join(recordDir, 'decisions', 'recorded.json');
    const recorded = existsSync(recordFile)
      ? ((JSON.parse(readFileSync(recordFile, 'utf8')) as { decisions?: DecisionFixture[] }).decisions ?? [])
      : [];
    const { entries, dropped, violations: recordingViolations } = orderRecording(cases, recorded);
    violations.push(...recordingViolations);
    const inventory = keyInventory(entries);
    console.log(
      `\nRecorded body keys: top-level [${inventory.top.join(', ')}]; per answer [${inventory.answer.join(', ')}]; ` +
        `usage [${inventory.usage.join(', ')}]`
    );
    if (dropped.length) console.log(`Dropped identifying fields: ${dropped.join(', ')}`);

    const text = `${JSON.stringify({ decisions: entries }, null, 2)}\n`;
    if (text.includes(apiKey)) violations.push('the recording contains the API key');
    if (/authorization|bearer/i.test(text)) violations.push('the recording mentions an Authorization header');

    if (violations.length) {
      console.error(`\n${violations.length} violation(s); the recording was not written:`);
      for (const violation of violations) console.error(`- ${redact(violation)}`);
      return 1;
    }
    const outFile = options.outFile ?? DEFAULT_OUT;
    writeAtomically(outFile, text);
    console.log(`\nWrote ${entries.length} recorded decisions to ${outFile.startsWith(root) ? outFile.slice(root.length + 1) : outFile}.`);
    console.log('live check passed');
    return 0;
  } finally {
    await server?.stop();
    rmSync(temporary, { recursive: true, force: true });
  }
}

// Runs only when executed directly; tsx loads this file as CommonJS, and
// `require.main === module` also holds through a symlinked checkout.
if (require.main === module) {
  // Captured before liveCheck removes the key from process.env.
  const key = process.env['TYPESAFE_API_KEY'];
  liveCheck().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(key ? message.split(key).join('[redacted]') : message);
      process.exitCode = 1;
    }
  );
}
