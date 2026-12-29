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
import { capabilityCatalog } from '../server/capabilities';
import { browserFiles } from './browser-files';

// One source for the numbers: the compiler, both chat libraries and this text.
const limits = answerUiLimits();
const help = [
  'Usage: answer-ui instructions [--message]',
  '       answer-ui instructions --catalog',
  '       answer-ui instructions --turns <file|-> [--previous-block] [--model-intent|--agent-intent]',
  '       answer-ui check-message [--json] <file|->',
  '       answer-ui correct-message <file|->',
  '       answer-ui <check|compile> <file|->',
  '       answer-ui assets <directory>',
  '',
  'instructions            Print the model instructions for one plain JSX answer.',
  'instructions --message  Print the model instructions for a Markdown message',
  '                        with ' + limits.language + ' blocks.',
  'instructions --catalog  Print the portable capability catalog as JSON.',
  'instructions --turns    Select for a JSON array of human turns, oldest first.',
  '                        Use --previous-block if the last reply had a live block.',
  '                        --model-intent keeps the hybrid rules for ambiguous turns.',
  '                        --agent-intent leaves format selection to the answering model.',
  'check-message           Validate a Markdown message: at most ' +
    limits.blocks +
    ' ' +
    limits.language,
  '                        blocks, each run up to its first frame.',
  'check-message --json    Print the number of blocks and, for each one that is',
  '                        refused, its index, line and message. Warnings name a',
  '                        control that does nothing in a block that is shown.',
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
  if (command === 'instructions' && rest[0] === '--catalog' && rest.length === 1) {
    console.log(JSON.stringify(capabilityCatalog));
    return;
  }
  const turns = command === 'instructions' && rest[0] === '--turns';
  const json = command === 'check-message' && rest[0] === '--json';
  const [path, ...extra] = json || turns ? rest.slice(1) : rest;
  const flags = new Set(extra);
  const validFlags = turns && flags.size === extra.length &&
    !(flags.has('--model-intent') && flags.has('--agent-intent')) &&
    extra.every(flag => flag === '--previous-block' || flag === '--model-intent' || flag === '--agent-intent');
  if (
    command === 'instructions' &&
    !turns &&
    (!path || path === '--message') &&
    !extra.length
  ) {
    console.log(path ? messageInstructions() : instructions());
    return;
  }
  if (command === '--help' || command === '-h') {
    console.log(help);
    return;
  }
  if (command === 'assets' && path && path !== '-' && !extra.length)
    return stageAssets(path);
  if (
    !path ||
    (extra.length && !validFlags) ||
    (!turns && !['check', 'compile', 'check-message', 'correct-message'].includes(command))
  )
    throw Error(help);
  const input = path === '-' ? process.stdin : createReadStream(path);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  // JSON may spell a character as six, and a reply is a message of its own.
  const most = limits.messageUnits * (command === 'correct-message' ? 12 : 1);
  let source = '';
  for await (const bytes of input) {
    source += decoder.decode(bytes, { stream: true });
    if (source.length > most) throw Error('Region too large');
  }
  source += decoder.decode();
  if (turns) {
    const invalid = 'Expected a JSON array of user messages';
    let questions: unknown;
    try {
      questions = JSON.parse(source);
    } catch {
      // SyntaxError can include excerpts of the user's conversation.
      throw Error(invalid);
    }
    if (!Array.isArray(questions) || !questions.every(q => typeof q === 'string'))
      throw Error(invalid);
    console.log(messageInstructions(questions, {
      previousBlock: flags.has('--previous-block'),
      intent: flags.has('--agent-intent') ? 'agent' : flags.has('--model-intent') ? 'model' : 'rules',
    }));
    return;
  }
  const engine = await createRuntime();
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
