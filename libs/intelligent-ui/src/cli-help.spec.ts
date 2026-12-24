import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { interactiveLimits } from '@threadplane/content/messages';

const root = resolve(import.meta.dirname, '..');
function cli(...args: string[]) {
  return spawnSync(
    process.execPath,
    [
      resolve(root, '../../node_modules/tsx/dist/cli.mjs'),
      'package/cli.ts',
      ...args,
    ],
    { cwd: root, encoding: 'utf8' }
  );
}

test('the help names every command and reads the limits from interactiveLimits()', () => {
  const { language, blocks, messageUnits } = interactiveLimits();
  const { stdout, status } = cli('--help');
  expect(status).toBe(0);
  expect(stdout).toBe(
    [
      'Usage: threadplane-ui instructions [--message]',
      '       threadplane-ui check-message <file|->',
      '       threadplane-ui <check|compile> <file|->',
      '       threadplane-ui assets <directory>',
      '',
      'instructions            Print the model instructions for one plain JSX answer.',
      'instructions --message  Print the model instructions for a Markdown message',
      `                        with ${language} blocks.`,
      `check-message           Validate a Markdown message: at most ${blocks} ${language}`,
      '                        blocks.',
      'check                   Validate one answer region and run its first frames.',
      'compile                 Print one region as NDJSON program records.',
      'assets                  Copy the browser runtime into a directory.',
      '',
      `Input is UTF-8 and at most ${messageUnits.toLocaleString('en-US')} UTF-16 code units. Pass - to read stdin.`,
      'No command makes a network request.',
      '',
    ].join('\n')
  );
  expect(stdout).toContain('at most 4 threadplane-ui-v1');
  expect(stdout).toContain('65,536 UTF-16 code units');
  expect(cli('-h').stdout).toBe(stdout);
}, 30000);

test('an unknown command prints the same help to stderr and fails', () => {
  const help = cli('--help').stdout;
  for (const args of [['render'], ['check'], ['instructions', '--chat']]) {
    const { stdout, stderr, status } = cli(...args);
    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toBe(help);
  }
}, 30000);
