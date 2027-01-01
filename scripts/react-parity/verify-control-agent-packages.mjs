import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { assertLocalResolutions } from './langgraph-package.mjs';
import {
  assertConsumerFiles,
  isolatedMiddlewareTemp,
  lockedMiddlewareManifest,
  packMiddleware,
  runMiddlewareConsumer as run,
} from './verify-middleware-package.mjs';

const { values } = parseArgs({
  options: { 'warm-cache': { type: 'boolean' } },
});
const warm = values['warm-cache'];
const root = resolve(import.meta.dirname, '../..');
const work = isolatedMiddlewareTemp(root, 'control-agent-');
const consumer = join(work, 'consumer');
const modules = join(consumer, 'node_modules');
const python = join(work, 'venv/bin/python');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

function installNode() {
  const middleware = packMiddleware(root, work);
  const [ui] = JSON.parse(
    run(
      'npm',
      ['pack', join(root, 'dist/libs/answer-ui'), '--ignore-scripts', '--json'],
      work
    )
  );
  assert.equal(ui.name, '@threadplane/answer-ui');
  const tarballs = {
    '@threadplane/middleware': 'file:' + middleware.tarball,
    '@threadplane/answer-ui': 'file:' + join(work, ui.filename),
  };
  const lock = json(join(root, 'package-lock.json'));
  const manifest = lockedMiddlewareManifest(middleware.manifest, lock);
  Object.assign(manifest.dependencies, tarballs, {
    zod: lock.packages['node_modules/zod'].version,
  });
  writeFileSync(join(consumer, 'package.json'), JSON.stringify(manifest));
  run(
    'npm',
    [
      'install',
      warm ? '--prefer-offline' : '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ],
    consumer
  );
  assertLocalResolutions(
    consumer,
    json(join(consumer, 'package-lock.json')),
    tarballs
  );
  assert.equal(
    realpathSync(join(modules, '.bin/answer-ui')),
    join(modules, '@threadplane/answer-ui/cli.js')
  );

  const files = run(
    process.execPath,
    [
      join(modules, 'typescript/bin/tsc'),
      '--strict',
      '--module',
      'NodeNext',
      '--target',
      'ES2022',
      '--types',
      'node',
      '--listFiles',
      'consumer.mts',
      'trajectory.mts',
    ],
    consumer
  );
  assertConsumerFiles(
    consumer,
    files
      .trim()
      .split(/\r?\n/)
      .map((file) => resolve(consumer, file))
  );
  console.log(
    'Strict NodeNext consumer compiled against',
    ui.filename,
    'and',
    middleware.manifest.version
  );
}

function installPython() {
  const project = join(root, 'packages/threadplane-middleware');
  const uv = (...args) =>
    run(
      'uv',
      [...(warm ? [] : ['--offline']), '--no-python-downloads', ...args],
      work,
      {
        UV_PROJECT_ENVIRONMENT: join(work, 'venv'),
        VIRTUAL_ENV: '',
        PYTHONPATH: '',
      }
    );
  uv(
    'sync',
    '--project',
    project,
    '--locked',
    '--no-dev',
    '--no-install-project'
  );
  uv('build', '--wheel', '--python', python, '--out-dir', work, project);
  const wheels = readdirSync(work).filter((file) => file.endsWith('.whl'));
  assert.equal(wheels.length, 1);
  uv(
    'pip',
    'install',
    '--python',
    python,
    '--no-index',
    '--no-deps',
    join(work, wheels[0])
  );
  console.log('Installed', wheels[0]);
}

function check(command, ...args) {
  return JSON.parse(
    execFileSync(command, args, {
      cwd: consumer,
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: join(modules, '.bin') + delimiter + dirname(process.execPath),
      },
    })
  );
}

try {
  cpSync(
    join(root, 'fixtures/react-parity/consumers/control-agent'),
    consumer,
    { recursive: true }
  );
  copyFileSync(
    join(root, 'examples/answer-ui-integration/slider.md'),
    join(consumer, 'slider.md')
  );
  copyFileSync(
    join(root, 'fixtures/generative-ui/answer-ui-test-trajectory.json'),
    join(consumer, 'trajectory.json')
  );
  installNode();
  const server = check(process.execPath, 'consumer.mjs');
  installPython();
  const cli = check(python, '-I', 'consumer.py');
  assert.deepEqual(cli, server);
  console.log(
    'Both agents verified a control edit with identical replay, reply and catalog digest.'
  );
  const report = check(process.execPath, 'trajectory.mjs');
  assert.deepEqual(report, { turns: 2, edits: 2 });
  assert.deepEqual(check(python, '-I', 'trajectory.py'), report);
  console.log('Both installed middleware packages verified the same trajectory.');
} finally {
  rmSync(work, { recursive: true, force: true });
}
