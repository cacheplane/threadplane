import { createReadStream } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { interactiveLimits } from '@threadplane/content/messages';
import {
  compileAnswer,
  compileMessage,
  instructions,
  messageInstructions,
} from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import { browserFiles } from './browser-files';

// One source for the numbers: the compiler, both chat libraries and this text.
const limits = interactiveLimits();
const help = [
  'Usage: threadplane-ui instructions [--message]',
  '       threadplane-ui check-message <file|->',
  '       threadplane-ui <check|compile> <file|->',
  '       threadplane-ui assets <directory>',
  '',
  'instructions            Print the model instructions for one plain JSX answer.',
  'instructions --message  Print the model instructions for a Markdown message',
  '                        with ' + limits.language + ' blocks.',
  'check-message           Validate a Markdown message: at most ' +
    limits.blocks +
    ' ' +
    limits.language,
  '                        blocks.',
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
async function main() {
  const [command, path, ...extra] = process.argv.slice(2);
  if (
    command === 'instructions' &&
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
    extra.length ||
    !['check', 'compile', 'check-message'].includes(command)
  )
    throw Error(help);
  const input = path === '-' ? process.stdin : createReadStream(path);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let source = '';
  for await (const bytes of input) {
    source += decoder.decode(bytes, { stream: true });
    if (source.length > interactiveLimits().messageUnits) throw Error('Region too large');
  }
  source += decoder.decode();
  if (command === 'check-message') {
    const regions = compileMessage(source);
    console.log('Valid message (' + regions.length + ' interactive regions)');
    return;
  }
  const programs = compileAnswer(source);
  // Validate actual guest output before writing any records to stdout.
  const guest = (await createRuntime()).open();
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
