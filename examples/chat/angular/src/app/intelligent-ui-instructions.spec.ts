/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The Python graph cannot import the engine, so it reads the engine's message
 * instructions from a text file committed next to it. This is the check that
 * the file is still what the engine prints: it fails when the two drift.
 *
 * Regenerate the file with
 * `npx nx run examples-chat-python:intelligent-ui-instructions`.
 *
 * The engine's CLI is run as a process, the way that target runs it. Importing
 * the compiler entry here would put the engine's sources into this
 * application's TypeScript program.
 */
const WORKSPACE = resolve(__dirname, '../../../../..');
const ENGINE = resolve(WORKSPACE, 'libs/intelligent-ui');
const RESOURCE = resolve(
  WORKSPACE,
  'examples/chat/python/src/prompts/intelligent_ui_message_instructions.txt',
);

describe('Intelligent UI instructions shipped with the Python graph', () => {
  it('are exactly what `threadplane-ui instructions --message` prints', () => {
    const printed = execFileSync(
      process.execPath,
      [resolve(WORKSPACE, 'node_modules/tsx/dist/cli.mjs'), 'package/cli.ts', 'instructions', '--message'],
      { cwd: ENGINE, encoding: 'utf8' },
    );
    expect(printed.length).toBeGreaterThan(1000);
    expect(readFileSync(RESOURCE, 'utf8')).toBe(printed);
  }, 60_000);
});
