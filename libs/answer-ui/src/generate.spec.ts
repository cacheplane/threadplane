import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

function preflight(command: 'generate' | 'revise', ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'answer-ui-budget-'));
  try {
    const questions = join(dir, 'questions.json');
    const system = join(dir, 'system.txt');
    const out = join(dir, 'answers.json');
    const threads = [
      { id: 'one', domain: 'math', need: 'value', turns: ['Private question', 'Why?'] },
      { id: 'two', domain: 'math', need: 'value', turns: ['Another question'] },
    ];
    writeFileSync(questions, JSON.stringify(command === 'generate' ? threads : threads.map(t => ({
      id: t.id, replies: t.turns.map(question => ({ question, text: 'Private answer', ms: 1 })),
    }))));
    writeFileSync(system, 'Private instructions');
    const result = spawnSync(process.execPath,
      ['--import', 'tsx', 'eval/' + command + '.mts', questions, ...(command === 'revise' ? [dir] : []), system, out, ...flags],
      { cwd: resolve(import.meta.dirname, '..'), encoding: 'utf8', env: { EVAL_MODEL: 'test' } });
    expect(existsSync(out)).toBe(false);
    expect(result.stdout + result.stderr).not.toContain('Private');
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a dry run counts follow-ups without credentials or an output file', () => {
  const { status, stdout } = preflight('generate', '--dry-run');
  expect(status).toBe(0);
  expect(stdout).toContain('2 threads, 3 turns, at most 3 model calls');
  expect(stdout).toContain('SDK retries disabled');
});

test.each([
  [[], 'requires --max-calls'],
  [['--max-calls', '2'], 'exceed --max-calls 2'],
  [['--max-calls', '2.5'], 'positive integer'],
  [['--max-calls', '3'], 'requires --live'],
  [['--max-calls', '3', '--live'], 'requires --stage'],
] as const)('checks the entire run before collecting with %j', (flags, message) => {
  const { status, stderr } = preflight('generate', ...flags);
  expect(status).toBe(1);
  expect(stderr).toContain(message);
});

test('screenshot revision counts the saved replies before reading any pictures or making calls', () => {
  const preview = preflight('revise', '--dry-run');
  expect(preview.status).toBe(0);
  expect(preview.stdout).toContain('at most 3 model calls');
  expect(preflight('revise').stderr).toContain('requires --max-calls');
  expect(preflight('revise', '--max-calls', '1').stderr).toContain('exceed --max-calls 1');
});
