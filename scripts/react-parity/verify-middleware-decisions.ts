// Proves `decide` works with the real classifier packages in both languages.
//
// Packs the built @threadplane/middleware, installs the tarball into an
// isolated copy of fixtures/decisions/consumer next to the real
// @langchain/core and @langchain/typesafe, starts the mock server in replay
// over fixtures/decisions/systemone, then type-checks the consumer and runs the
// JavaScript and Python runners over fixtures/decisions/records.json and
// compares their records.
//
// A case is covered when a decision fixture asks its questions about its
// input; the mock server confirms which requests it received and matched.
// Covered cases must not fail, must record the fixture's answers, model, usage
// and request id, and must record the same in both languages. Uncovered cases
// must fail open in both languages. At least one case must be covered;
// `--require-all` makes any uncovered case a failure. `--fixtures <dir>`
// replays another fixture folder (default fixtures/decisions/systemone).
//
// Expects a prior build of dist/libs/middleware, as verify-middleware-package
// does. No real key is used and no .env file is read.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { startAimock } from '../../libs/e2e-harness/src/aimock-runner';
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  loadDecisionFixtures,
  type DecisionFixture,
  type DecisionRequestInfo,
} from '../../libs/e2e-harness/src/decision-mount';

export interface RecordCase {
  readonly name: string;
  readonly definition: { readonly questions: Record<string, unknown> };
  readonly input: unknown;
}

export interface DecisionRecordLike {
  readonly outcome: { readonly status: string; readonly reason?: string };
  readonly requestId?: string;
  readonly [key: string]: unknown;
}

export interface RunnerLine {
  readonly case: string;
  readonly record: DecisionRecordLike;
  readonly asyncRecord?: DecisionRecordLike;
}

const root = realpathSync(resolve(process.cwd()));
export const recordsPath = join(root, 'fixtures/decisions/records.json');
export const BUILD_COMMAND = 'npx nx run-many -t build --projects=middleware --configuration=production';
const pythonPackage = join(root, 'packages/threadplane-middleware');
const PINNED = ['@langchain/core', '@langchain/langgraph', '@langchain/typesafe', 'typescript'];
const USAGE =
  'usage: node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/react-parity/verify-middleware-decisions.ts [--require-all] [--fixtures <dir>]';

interface Options {
  readonly requireAll: boolean;
  readonly fixtureDir: string;
}

/** Parses the CLI flags; null on an unknown flag or a flag missing its value. */
function parseOptions(args: readonly string[]): Options | null {
  let requireAll = false;
  let fixtureDir = join(root, 'fixtures/decisions/systemone');
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--require-all') requireAll = true;
    else if (arg === '--fixtures') {
      const value = args[++i];
      if (!value || value.startsWith('--')) return null;
      fixtureDir = resolve(value);
    } else return null;
  }
  return { requireAll, fixtureDir };
}

/** Record fields that differ per run by design. */
function comparable(record: DecisionRecordLike): Record<string, unknown> {
  const { id: _id, at: _at, latencyMs: _latencyMs, ...rest } = record;
  return rest;
}

function describe(record: DecisionRecordLike): string {
  const { status, reason } = record.outcome;
  return reason ? `${status} (${reason})` : status;
}

/**
 * Runs a runner without blocking this process, which hosts the mock server
 * (the shared helper uses spawnSync). Same environment hygiene as that helper.
 */
export function runAsync(command: string, args: readonly string[], cwd: string, env: Record<string, string>): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 180_000,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (status) => {
      if (status === 0) resolvePromise(stdout);
      else reject(new Error(`${command} ${args.join(' ')} failed (${status}):\n${stdout}${stderr}`));
    });
  });
}

export function parseLines(output: string, runner: string): Map<string, RunnerLine> {
  const lines = new Map<string, RunnerLine>();
  for (const text of output.split(/\r?\n/)) {
    if (!text.startsWith('{')) continue;
    const line = JSON.parse(text) as RunnerLine;
    if (lines.has(line.case)) throw new Error(`${runner} printed case "${line.case}" twice`);
    lines.set(line.case, line);
  }
  return lines;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return isDeepStrictEqual([...a].sort(), [...b].sort());
}

type Plain = Record<string, unknown>;

/**
 * How a recorded answer differs from the provider answer the fixture replays,
 * through the documented mapping, or null when it matches.
 */
function answerDifference(wire: unknown, recorded: unknown): string | null {
  const w = (wire ?? {}) as Plain;
  const r = (recorded ?? {}) as Plain;
  const expected: Plain =
    w['type'] === 'noul'
      ? { type: 'yesNo', probability: w['noul'] }
      : w['type'] === 'choice' || w['type'] === 'score'
      ? {
          type: w['type'],
          ...(w['type'] === 'choice' ? { choice: w['choice'] } : { score: w['score'] }),
          probabilities: w['probabilities'],
          ...(w['confidence'] !== undefined ? { confidence: w['confidence'] } : {}),
        }
      : { unsupported: w['type'] };
  return isDeepStrictEqual(r, expected) ? null : `recorded ${JSON.stringify(r)}, fixture implies ${JSON.stringify(expected)}`;
}

/** Differences between a covered case's record and the fixture body it replays. */
function fixtureDifferences(ids: readonly string[], fixture: DecisionFixture, record: DecisionRecordLike): string[] {
  const body = (fixture.response.body ?? {}) as Plain;
  const wireAnswers = (body['answers'] ?? {}) as Plain;
  const answers = (record['answers'] ?? {}) as Plain;
  const out: string[] = [];
  for (const id of ids) {
    const difference = answerDifference(wireAnswers[id], answers[id]);
    if (difference) out.push(`answer "${id}" ${difference}`);
  }
  if (record['model'] !== body['model']) out.push(`model ${JSON.stringify(record['model'])}, fixture has ${JSON.stringify(body['model'])}`);
  const usage = (body['usage'] ?? {}) as Plain;
  const tokens = typeof usage['input_tokens'] === 'number' ? usage['input_tokens'] : undefined;
  if (record['inputTokens'] !== tokens) out.push(`inputTokens ${JSON.stringify(record['inputTokens'])}, fixture has ${JSON.stringify(tokens)}`);
  if (record.requestId !== fixture.response.requestId) {
    out.push(`requestId ${JSON.stringify(record.requestId)}, fixture has ${JSON.stringify(fixture.response.requestId)}`);
  }
  return out;
}

/**
 * The requests the mock server must have received from one runner: one per
 * case per call (`perCase`), in case order, matched exactly when covered.
 */
function requestDifferences(
  runner: string,
  cases: readonly RecordCase[],
  coveredNames: ReadonlySet<string>,
  perCase: number,
  received: readonly DecisionRequestInfo[]
): string[] {
  const expected = cases.flatMap((c) =>
    Array.from({ length: perCase }, () => ({
      questionIds: Object.keys(c.definition.questions).sort(),
      matched: coveredNames.has(c.name),
    }))
  );
  if (isDeepStrictEqual(received.map((r) => ({ questionIds: [...r.questionIds], matched: r.matched })), expected)) return [];
  return [
    `${runner} sent the mock server ${received.length} request(s), expected ${expected.length}\n` +
      `    expected: ${JSON.stringify(expected)}\n    received: ${JSON.stringify(received)}`,
  ];
}

function assertInstalledPins(consumer: string, audit: (directory: string) => string[]): void {
  const lock = JSON.parse(readFileSync(join(consumer, 'package-lock.json'), 'utf8'));
  for (const name of PINNED) {
    const locked = lock.packages?.[`node_modules/${name}`]?.version;
    const installed = JSON.parse(readFileSync(join(consumer, 'node_modules', name, 'package.json'), 'utf8')).version;
    if (!locked || installed !== locked) throw new Error(`${name} installed ${installed}, lock pins ${locked}`);
  }
  const middleware = join(consumer, 'node_modules/@threadplane/middleware');
  if (lstatSync(middleware).isSymbolicLink()) throw new Error('Installed middleware is a symlink');
  const errors = audit(middleware);
  if (errors.length) throw new Error(errors.join('\n'));
}

function judge(
  cases: readonly RecordCase[],
  fixtures: readonly DecisionFixture[],
  js: Map<string, RunnerLine>,
  py: Map<string, RunnerLine>,
  requireAll: boolean
): { failures: string[]; summary: string[]; coveredNames: Set<string> } {
  const failures: string[] = [];
  const summary: string[] = [];
  const used = new Set<DecisionFixture>();
  const coveredNames = new Set<string>();
  for (const testCase of cases) {
    const ids = Object.keys(testCase.definition.questions).sort();
    const jsLine = js.get(testCase.name);
    const pyLine = py.get(testCase.name);
    if (!jsLine || !pyLine || !pyLine.asyncRecord) {
      failures.push(`case "${testCase.name}": ${!jsLine ? 'JavaScript' : 'Python'} printed no record`);
      continue;
    }
    const records = [
      ['JavaScript', jsLine.record],
      ['Python decide', pyLine.record],
      ['Python adecide', pyLine.asyncRecord],
    ] as const;
    const fixture = fixtures.find(
      (f) => sameIds(f.match.questionIds, ids) && isDeepStrictEqual(f.match.state, testCase.input)
    );
    const outcomes = records.map(([runner, record]) => `${runner} ${describe(record)}`).join(', ');
    if (fixture) {
      used.add(fixture);
      coveredNames.add(testCase.name);
      for (const [runner, record] of records) {
        if (record.outcome.status === 'failed') {
          failures.push(`case "${testCase.name}": ${runner} outcome is ${describe(record)} although a fixture covers it`);
        }
        for (const difference of fixtureDifferences(ids, fixture, record)) {
          failures.push(`case "${testCase.name}": ${runner} ${difference}`);
        }
      }
      summary.push(`  covered  ${testCase.name}: ${outcomes}; requestId ${fixture.response.requestId}`);
    } else {
      for (const [runner, record] of records) {
        if (record.outcome.status !== 'failed') {
          failures.push(`case "${testCase.name}": no fixture covers it, yet ${runner} outcome is ${describe(record)} (expected failed)`);
        }
      }
      if (requireAll) failures.push(`case "${testCase.name}": no decision fixture covers it (--require-all)`);
      summary.push(`  missing  ${testCase.name}: ${outcomes}`);
    }
    const expected = comparable(jsLine.record);
    for (const [runner, record] of records.slice(1)) {
      if (!isDeepStrictEqual(comparable(record), expected)) {
        failures.push(
          `case "${testCase.name}": ${runner} record differs from JavaScript\n` +
            `    JavaScript: ${JSON.stringify(expected)}\n    ${runner}: ${JSON.stringify(comparable(record))}`
        );
      }
    }
  }
  fixtures.forEach((fixture, index) => {
    if (used.has(fixture)) return;
    const ids = [...fixture.match.questionIds].sort();
    const near = cases.filter((c) => sameIds(Object.keys(c.definition.questions), ids)).map((c) => `"${c.name}"`);
    failures.push(
      `decision fixture #${index} (questions [${ids.join(', ')}], requestId ${JSON.stringify(fixture.response.requestId)}) matches no case` +
        (near.length ? `: its state differs from the input of ${near.join(', ')}, which therefore recorded failed outcomes` : '')
    );
  });
  if (coveredNames.size === 0) {
    failures.push('no decision fixture covers any case: fail-open alone proves nothing about the real clients');
  }
  return { failures, summary, coveredNames };
}

export interface DecisionsConsumer {
  /** Remove with rmSync(temporary, { recursive: true, force: true }) when done. */
  readonly temporary: string;
  readonly consumer: string;
}

/**
 * Packs the built middleware into an isolated copy of
 * fixtures/decisions/consumer next to the pinned real classifier packages,
 * and type-checks the consumer.
 */
export async function prepareDecisionsConsumer(): Promise<DecisionsConsumer> {
  // Loaded dynamically: this script runs as CommonJS and the helpers module is
  // ESM with top-level await.
  const { auditMiddlewarePackage, isolatedMiddlewareTemp, packMiddleware, runMiddlewareConsumer } = await import(
    './verify-middleware-package.mjs'
  );
  if (!existsSync(join(root, 'dist/libs/middleware/package.json'))) {
    throw new Error(`dist/libs/middleware is missing; build it first: ${BUILD_COMMAND}`);
  }
  const temporary: string = isolatedMiddlewareTemp(root, 'threadplane-decisions-consumer-');
  try {
    const { tarball } = packMiddleware(root, temporary);
    const consumer = join(temporary, 'consumer');
    cpSync(join(root, 'fixtures/decisions/consumer'), consumer, { recursive: true });
    // The committed lock pins every third-party package; the tarball's path
    // changes per run, so it is added afterwards without touching the lock.
    runMiddlewareConsumer('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], consumer);
    runMiddlewareConsumer('npm', ['install', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund', tarball], consumer);
    assertInstalledPins(consumer, auditMiddlewarePackage);

    runMiddlewareConsumer(process.execPath, [join(consumer, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], consumer);
    console.log('contracts.ts type-checks against the real @langchain/core and @langchain/typesafe.');
    return { temporary, consumer };
  } catch (error) {
    rmSync(temporary, { recursive: true, force: true });
    throw error;
  }
}

export interface RunnerOutputs {
  readonly js: Map<string, RunnerLine>;
  readonly py: Map<string, RunnerLine>;
  readonly jsReceived: DecisionRequestInfo[];
  readonly pyReceived: DecisionRequestInfo[];
}

/** The environment added for the two runner processes, the only children that receive the key. */
export function runnerEnvironment(connection: { readonly apiKey: string; readonly baseUrl: string }): Record<string, string> {
  return {
    TYPESAFE_API_KEY: connection.apiKey,
    TYPESAFE_BASE_URL: connection.baseUrl,
    LANGSMITH_TRACING: 'false',
    LANGCHAIN_TRACING_V2: 'false',
  };
}

/**
 * Runs the JavaScript runner (decide per case) and then the Python runner
 * (decide and adecide per case) against a System One server at `baseUrl`.
 * The key reaches the runners through their environment only. `received` is
 * the replay observer's list, split per runner.
 */
export async function runDecisionRunners(
  consumer: string,
  connection: { readonly apiKey: string; readonly baseUrl: string },
  received: DecisionRequestInfo[] = []
): Promise<RunnerOutputs> {
  const env = runnerEnvironment(connection);
  const js = parseLines(await runAsync(process.execPath, ['runtime.mjs', recordsPath], consumer, env), 'JavaScript');
  const jsReceived = received.splice(0);
  const py = parseLines(
    await runAsync(
      'uv',
      ['run', '--locked', '--extra', 'test', 'python', 'tests/replay_decisions.py', recordsPath],
      pythonPackage,
      env
    ),
    'Python'
  );
  const pyReceived = received.splice(0);
  return { js, py, jsReceived, pyReceived };
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  if (!options) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const { requireAll, fixtureDir } = options;
  const cases = (JSON.parse(readFileSync(recordsPath, 'utf8')) as { cases: RecordCase[] }).cases;
  const decisionsDir = join(fixtureDir, 'decisions');
  const fixtures = existsSync(decisionsDir) ? loadDecisionFixtures(decisionsDir) : [];

  const { temporary, consumer } = await prepareDecisionsConsumer();
  let server: Awaited<ReturnType<typeof startAimock>> | undefined;
  try {
    const received: DecisionRequestInfo[] = [];
    server = await startAimock({
      mode: 'replay',
      fixturePath: fixtureDir,
      onDecisionRequest: (info) => received.push(info),
    });
    const { js, py, jsReceived, pyReceived } = await runDecisionRunners(
      consumer,
      { apiKey: 'test-not-used', baseUrl: server.url },
      received
    );

    const { failures, summary, coveredNames } = judge(cases, fixtures, js, py, requireAll);
    // JavaScript calls decide once per case; Python calls decide and adecide.
    failures.push(
      ...requestDifferences('JavaScript', cases, coveredNames, 1, jsReceived),
      ...requestDifferences('Python', cases, coveredNames, 2, pyReceived)
    );
    const covered = coveredNames.size;
    console.log(`Decision records from ${cases.length} cases (JavaScript decide, Python decide and adecide):`);
    for (const line of summary) console.log(line);
    console.log(
      `Covered ${covered} of ${cases.length} cases; ${cases.length - covered} not covered` +
        (requireAll ? '.' : ' (allowed until every case is recorded; --require-all makes it a failure).')
    );
    if (failures.length) {
      console.error(`\n${failures.length} failure(s):`);
      for (const failure of failures) console.error(`- ${failure}`);
      process.exitCode = 1;
      return;
    }
    console.log(
      `The mock server received the expected ${jsReceived.length} JavaScript and ${pyReceived.length} Python requests.`
    );
    console.log('Both languages agree with the real classifier packages.');
  } finally {
    await server?.stop();
    rmSync(temporary, { recursive: true, force: true });
  }
}

// Runs only when executed directly (tsx loads this file as CommonJS), so
// scripts/decisions/live-check.ts can import the helpers above.
// `require.main === module` compares module objects, so it also holds when the
// checkout is reached through a symlink (a path comparison would not).
if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
