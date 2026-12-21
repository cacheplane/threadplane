import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateApiReference } from './api-reference/generate';
export { generateApiReference } from './api-reference/generate';
if (
  process.argv[1] !== undefined &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--check'))
    throw new Error(
      'API reference generation accepts only --check; all entrypoints share one link registry.'
    );
  generateApiReference({
    root: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../..'
    ),
    check: args.includes('--check'),
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
