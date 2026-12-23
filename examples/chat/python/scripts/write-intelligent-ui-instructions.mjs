/**
 * Regenerates the Intelligent UI instructions the Python graph reads:
 * src/prompts/intelligent_ui_message_instructions.txt, the output of the
 * engine's `threadplane-ui instructions --message`.
 *
 *   npx nx run examples-chat-python:intelligent-ui-instructions
 *
 * The file is replaced only after the CLI has exited cleanly and printed the
 * instructions. A shell redirection would empty it first, and an engine that
 * does not compile would then leave the graph with an empty prompt.
 *
 *   --out <file>     write here instead (tests)
 *   -- <command...>  run this instead of the engine CLI (tests)
 */
import { spawnSync } from 'node:child_process';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const engine = resolve(repoRoot, 'libs/intelligent-ui');

const args = process.argv.slice(2);
const split = args.indexOf('--');
const own = split < 0 ? args : args.slice(0, split);
const given = split < 0 ? [] : args.slice(split + 1);
const outAt = own.indexOf('--out');
const out = resolve(
  outAt >= 0 && own[outAt + 1]
    ? own[outAt + 1]
    : resolve(repoRoot, 'examples/chat/python/src/prompts/intelligent_ui_message_instructions.txt')
);
const command = given.length
  ? given
  : [
      process.execPath,
      resolve(repoRoot, 'node_modules/tsx/dist/cli.mjs'),
      'package/cli.ts',
      'instructions',
      '--message',
    ];

function refuse(reason) {
  console.error(`${reason}\n${out} was left as it was.`);
  process.exit(1);
}

const run = spawnSync(command[0], command.slice(1), {
  cwd: given.length ? process.cwd() : engine,
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'inherit'],
});
if (run.error) refuse(`The instructions command did not start: ${run.error.message}`);
if (run.status !== 0)
  refuse(`The instructions command failed (${run.signal ?? `exit ${run.status}`}).`);
// Every version of the instructions shows the model a fence in this language.
if (!run.stdout.includes('```threadplane-ui-v1\n'))
  refuse('The instructions command did not print the message instructions.');

// Written beside the target and moved into place, so the file is never
// half-written.
const draft = `${out}.${process.pid}.tmp`;
try {
  writeFileSync(draft, run.stdout, 'utf8');
  renameSync(draft, out);
} catch (error) {
  rmSync(draft, { force: true });
  refuse(`The instructions could not be written: ${error instanceof Error ? error.message : error}`);
}
console.log(`Wrote ${out} (${Buffer.byteLength(run.stdout)} bytes).`);
