/**
 * `nx run answer-ui:build`. Every application that compiles a chat from source
 * asks for the package, so a browser suite with several dev servers runs this
 * several times at once. The first one builds. The others leave the files
 * alone, because a dev server that is up already watches them.
 */
import { execFileSync } from 'node:child_process';
import { buildOnce } from './build-once.mjs';

const node = (...args: string[]) =>
  execFileSync(process.execPath, args, { stdio: 'inherit' });

const built = await buildOnce({
  inputs: [
    '.',
    '../content/src',
    '../core/src',
    '../../tsconfig.base.json',
    // The bundled packages.
    '../../package-lock.json',
  ],
  ignore: ['dist', 'node_modules', 'e2e', 'eval', 'install'],
  outputs: ['../../dist/libs/answer-ui', 'dist/types', 'dist/ng'],
  stamp: 'dist/build.stamp',
  run() {
    node('../../node_modules/typescript/bin/tsc', '-p', 'tsconfig.lib.json');
    node('../../node_modules/tsx/dist/cli.mjs', 'build-package.mts');
  },
});
if (!built) console.log('The package is up to date');
