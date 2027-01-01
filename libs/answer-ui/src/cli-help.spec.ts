import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { beforeAll, expect, test } from 'vitest';
import { answerUiLimits } from '@threadplane/content/messages';

const root = resolve(import.meta.dirname, '..');
// Keep each invocation in its own process, but compile the CLI only once.
let command: string;
beforeAll(async () => {
  const folder = await mkdtemp(resolve(tmpdir(), 'answer-ui-cli-'));
  command = resolve(folder, 'cli.mjs');
  try {
    await build({
      entryPoints: [resolve(root, 'package/cli.ts')],
      platform: 'node', format: 'esm', bundle: true, outfile: command,
    });
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
  return () => rm(folder, { recursive: true, force: true });
});

function cli(...args: string[]) {
  return run(args);
}
function run(args: string[], input?: string) {
  return spawnSync(
    process.execPath,
    [command, ...args],
    { cwd: root, encoding: 'utf8', input }
  );
}

test('the help names every command and reads the limits from answerUiLimits()', () => {
  const { language, blocks, messageUnits } = answerUiLimits();
  const { stdout, status } = cli('--help');
  expect(status).toBe(0);
  expect(stdout).toBe(
    [
      'Usage: answer-ui instructions [--message]',
      '       answer-ui check-message [--json] <file|->',
      '       answer-ui replay-controls -',
      '       answer-ui test-trajectory <file|->',
      '       answer-ui correct-message <file|->',
      '       answer-ui <check|compile> <file|->',
      '       answer-ui assets <directory>',
      '',
      'instructions            Print the model instructions for one plain JSX answer.',
      'instructions --message  Print the model instructions for a Markdown message',
      `                        with ${language} blocks.`,
      `check-message           Validate a Markdown message: at most ${blocks} ${language}`,
      '                        blocks, each run up to its first frame.',
      'check-message --json    Print the number of blocks and, for each one that is',
      '                        refused, its index, line and message. Warnings name a',
      '                        control that does nothing in a block that is shown.',
      'replay-controls         Read {previous, claim} on stdin. Print readings or null.',
      'test-trajectory         Check recorded answers and control edits from JSON.',
      'correct-message         Read {"message"} as JSON and print the model request that',
      '                        would correct its first refused block, or else the',
      '                        first with a warning, or null. Read {"message",',
      '                        "reply"} and print the corrected message, or null',
      '                        when the reply cannot be used.',
      'check                   Validate one answer region and run its first frames.',
      'compile                 Print one region as NDJSON program records.',
      'assets                  Copy the browser runtime into a directory.',
      '',
      `Input is UTF-8 and at most ${messageUnits.toLocaleString('en-US')} UTF-16 code units. Pass - to read stdin.`,
      'No command makes a network request.',
      '',
    ].join('\n')
  );
  expect(stdout).toContain('at most 4 answer-ui-v1');
  expect(stdout).toContain('65,536 UTF-16 code units');
  expect(cli('-h').stdout).toBe(stdout);
}, 120_000);

test('an unknown command prints the same help to stderr and fails', () => {
  const help = cli('--help').stdout;
  for (const args of [['render'], ['check'], ['instructions', '--chat']]) {
    const { stdout, stderr, status } = cli(...args);
    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toBe(help);
  }
}, 120_000);

test('test-trajectory runs the shared middleware checks and reports only counts', () => {
  const fixture = resolve(root, '../../fixtures/generative-ui/answer-ui-test-trajectory.json');
  const { status, stdout } = cli('test-trajectory', fixture);
  expect(status).toBe(0);
  expect(JSON.parse(stdout)).toEqual({ turns: 2, edits: 2 });
}, 30_000);

test('retired selection flags point to middleware without echoing input', () => {
  for (const args of [['--catalog'], ['--turns'], ['--turns', '-']]) {
    const input = '[{"role":"system","content":"PRIVATE_MARKER"}]';
    const result = run(['instructions', ...args], input);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Use createAnswerUi from @threadplane/middleware/answer-ui');
    expect(result.stderr).not.toContain('PRIVATE_MARKER');
  }
}, 30000);

const block = (source: string) => '```answer-ui-v1\n' + source + '\n```';
const good = 'function Answer() {\n  return (\n    <stack>\n      <text>Hi</text>\n    </stack>\n  )\n}';
const bad = good.replace('Hi', '{missing}');

test('check-message keeps its output and names a refused block with --json', () => {
  const sound = `One.\n\n${block(good)}\n`;
  expect(run(['check-message', '-'], sound).stdout).toBe(
    'Valid message (1 interactive regions)\n'
  );

  const broken = `${sound}\n${block(bad)}\n`;
  const plain = run(['check-message', '-'], broken);
  expect(plain.status).toBe(1);
  expect(plain.stdout).toBe('');
  const { status, stdout } = run(['check-message', '--json', '-'], broken);
  expect(status).toBe(1);
  expect(JSON.parse(stdout)).toEqual({
    blocks: 2,
    diagnostics: [{ index: 1, line: 4, message: 'Unbound name missing' }],
  });
}, 120_000);

test('check-message warns about a control that does nothing and accepts the message', () => {
  const idle = `Hi.\n\n${block(
    good.replace(
      '<text>Hi</text>',
      '<input label="Hours" type="range" min={1} max={9} value={4} onChange={() => {}} />'
    )
  )}\n`;
  const plain = run(['check-message', '-'], idle);
  // A server that throws a refused message away must keep this one.
  expect([plain.status, plain.stdout]).toEqual([
    0,
    'Valid message (1 interactive regions)\n',
  ]);
  expect(plain.stderr).toMatch(/^Warning: block 1, line 4: The input "Hours" does nothing/);
  const { status, stdout } = run(['check-message', '--json', '-'], idle);
  expect(status).toBe(0);
  expect(JSON.parse(stdout)).toEqual({
    blocks: 1,
    diagnostics: [],
    warnings: [{ index: 0, line: 4, message: expect.stringContaining('"Hours"') }],
  });
}, 120_000);

test('check-message says that a message has no block, which is no error', () => {
  const { status, stdout, stderr } = run(
    ['check-message', '-'],
    block(good).replace('ui-v1', 'ui-v2')
  );
  expect([status, stderr]).toEqual([0, '']);
  expect(stdout).toContain('No interactive block found');
  expect(stdout).toContain('```answer-ui-v1');
}, 60000);

test('a block that compiles and fails when it first runs is refused too', () => {
  const broken = block(good.replace('Hi', '{[2].find(n => n > 2).size}'));
  const line = 4;
  const message =
    "Failed when it first ran, at or before child 1 of the stack: cannot read property 'size' of undefined";
  const plain = run(['check-message', '-'], broken);
  expect([plain.status, plain.stdout]).toEqual([1, '']);
  expect(plain.stderr).toBe(`Block 1, line ${line}: ${message}\n`);
  expect(
    JSON.parse(run(['check-message', '--json', '-'], broken).stdout)
  ).toEqual({ blocks: 1, diagnostics: [{ index: 0, line, message }] });
  const correct = (input: unknown) =>
    JSON.parse(run(['correct-message', '-'], JSON.stringify(input)).stdout);
  expect(correct({ message: broken }).request.input).toContain(
    `Line ${line}: ${message}`
  );
  expect(correct({ message: broken, reply: good })).toEqual({
    message: block(good),
  });
}, 60000);

test('correct-message prints a request, then the corrected message', () => {
  const message = `One.\n\n${block(good)}\n\nTwo.\n\n${block(bad)}\n\nEnd.`;
  const correct = (input: unknown) =>
    JSON.parse(run(['correct-message', '-'], JSON.stringify(input)).stdout);
  const { request } = correct({ message });
  expect(request.input).toContain('Line 4: Unbound name missing');
  expect(correct({ message, reply: good })).toEqual({
    message: message.replace(bad, good),
  });
  expect(run(['correct-message', '-'], '{"message":1}').status).toBe(1);
}, 60000);
