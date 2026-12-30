/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Keep the historical benchmark reproducible. Production uses the agent catalog.
// Regenerate with `npx nx run examples-chat-python:answer-ui-instructions`.
const WORKSPACE = resolve(__dirname, '../../../../..');
const ENGINE = resolve(WORKSPACE, 'libs/answer-ui');
const RESOURCE = resolve(
  WORKSPACE,
  'examples/chat/python/scripts/prompts/answer_ui_message_instructions.txt',
);

describe('Answer UI instructions used by the historical Python benchmark', () => {
  it('are exactly what `answer-ui instructions --message` prints', () => {
    const printed = execFileSync(
      process.execPath,
      [resolve(WORKSPACE, 'node_modules/tsx/dist/cli.mjs'), 'package/cli.ts', 'instructions', '--message'],
      { cwd: ENGINE, encoding: 'utf8' },
    );
    expect(printed.length).toBeGreaterThan(1000);
    expect(readFileSync(RESOURCE, 'utf8')).toBe(printed);
  }, 60_000);
});
