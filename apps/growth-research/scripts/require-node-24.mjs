// Growth Research runs its TypeScript scripts with Node's native type stripping
// (`node scripts/*.mts`) and deploys on Node 24, as package.json `engines` and
// the CI job say. Older Node fails those scripts with an unhelpful
// ERR_UNKNOWN_FILE_EXTENSION, so stop first with the actual requirement. Plain
// JavaScript on purpose: this file must load on the Node it rejects.
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const message = `growth-research requires Node 24 or newer; this is Node ${process.version}. Switch first, for example with \`nvm use 24\`.`;
const supported = Number(process.versions.node.split('.')[0]) >= 24;

if (!supported) {
  if (
    process.argv[1] !== undefined &&
    existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  ) {
    console.error(message);
    process.exit(1);
  }
  throw new Error(message);
}
