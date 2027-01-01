#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerUiLimits } from '@threadplane/content/messages';
import {
  applyCorrection,
  checkMessage,
  compileAnswerUi,
  correctionRequest,
  type GuestEngine,
  instructions,
  messageInstructions,
} from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import { browserFiles } from './browser-files';
import { testTrajectory } from './test-trajectory';

// One source for the numbers: the compiler, both chat libraries and this text.
const limits = answerUiLimits();
const help = [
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
  '                        with ' + limits.language + ' blocks.',
  'check-message           Validate a Markdown message: at most ' +
    limits.blocks +
    ' ' +
    limits.language,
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
  'Input is UTF-8 and at most ' +
    limits.messageUnits.toLocaleString('en-US') +
    ' UTF-16 code units. Pass - to read stdin.',
  'No command makes a network request.',
].join('\n');
async function stageAssets(directory: string) {
  const root = dirname(fileURLToPath(import.meta.url));
  for (const file of browserFiles) {
    const destination = resolve(directory, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(resolve(root, file), destination);
  }
}
function correct(input: string, engine: GuestEngine) {
  const { message, reply } = JSON.parse(input) as Record<string, unknown>;
  if (
    typeof message !== 'string' ||
    (reply !== undefined && typeof reply !== 'string')
  )
    throw Error('Expected {"message"} or {"message", "reply"}');
  return reply === undefined
    ? { request: correctionRequest(message, engine) ?? null }
    : { message: applyCorrection(message, reply, engine) ?? null };
}
async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'instructions') {
    if (rest.includes('--catalog') || rest.includes('--turns'))
      throw Error(
        'Only static instructions are available. Use createAnswerUi from @threadplane/middleware/answer-ui for per-turn instructions.'
      );
    if (rest.length && !(rest.length === 1 && rest[0] === '--message')) throw Error(help);
    console.log(rest.length ? messageInstructions() : instructions());
    return;
  }
  if (command === 'replay-controls' && rest[0] !== '-') throw Error(help);
  const json = command === 'check-message' && rest[0] === '--json';
  const [path, ...extra] = json ? rest.slice(1) : rest;
  if (command === '--help' || command === '-h') {
    console.log(help);
    return;
  }
  if (command === 'assets' && path && path !== '-' && !extra.length)
    return stageAssets(path);
  if (
    !path ||
    extra.length ||
    !['check', 'compile', 'check-message', 'correct-message', 'test-trajectory', 'replay-controls'].includes(command)
  )
    throw Error(help);
  const input = path === '-' ? process.stdin : createReadStream(path);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  // JSON may spell a character as six, and a reply is a message of its own.
  const most = limits.messageUnits * (command === 'test-trajectory' ? 48 : command === 'correct-message' || command === 'replay-controls' ? 12 : 1);
  let source = '';
  for await (const bytes of input) {
    source += decoder.decode(bytes, { stream: true });
    if (source.length > most) throw Error('Region too large');
  }
  source += decoder.decode();
  if (command === 'replay-controls') {
    const { createControlReplay } = await import('../src/control-replay.js');
    const replay = await createControlReplay();
    try {
      const { previous, claim } = JSON.parse(source);
      console.log(JSON.stringify(replay(previous, claim) ?? null));
    } catch {
      console.log('null');
    }
    return;
  }
  const engine = await createRuntime();
  if (command === 'test-trajectory') {
    let turns: unknown;
    try { turns = JSON.parse(source); }
    catch { throw Error('Invalid Answer UI trajectory'); }
    console.log(JSON.stringify(testTrajectory(turns, engine)));
    return;
  }
  if (command === 'correct-message') {
    console.log(JSON.stringify(correct(source, engine)));
    return;
  }
  if (command === 'check-message') {
    const found = checkMessage(source, engine);
    const { blocks, diagnostics, warnings = [] } = found;
    if (diagnostics.length) process.exitCode = 1;
    if (json) {
      console.log(JSON.stringify(found));
      return;
    }
    // The page shows these blocks, so they do not fail the check.
    for (const { index, line, message } of warnings)
      console.error(`Warning: block ${index + 1}, line ${line}: ${message}`);
    if (!blocks)
      console.log(
        'No interactive block found. A block opens with a ```' +
          limits.language +
          ' line of its own'
      );
    else if (!diagnostics.length)
      console.log('Valid message (' + blocks + ' interactive regions)');
    else
      for (const { index, line, message } of diagnostics)
        console.error(`Block ${index + 1}, line ${line}: ${message}`);
    return;
  }
  const programs = compileAnswerUi(source);
  // Validate actual guest output before writing any records to stdout.
  const guest = engine.open();
  try {
    for (const program of programs) guest.install(program);
  } finally {
    guest.dispose();
  }
  if (command === 'check') {
    console.log('Valid interactive answer (' + programs.length + ' revisions)');
    return;
  }
  for (const program of programs)
    console.log(JSON.stringify({ type: 'program', program }));
  console.log(JSON.stringify({ type: 'done', revision: programs.length }));
}
main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Could not compile answer'
  );
  process.exitCode = 1;
});
