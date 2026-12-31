// Build the SDKs once. Each lane upgrades an existing 0.4.0 install and lockfile.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import {
  ANGULAR_LANES,
  SUPPORTED_ANGULAR_MAJORS,
} from '../../examples/chat/smoke/angular-versions.mjs';
import { packLocalArtifacts, runConsumer } from './verify-packages.mjs';

const root = resolve(import.meta.dirname, '../..');
const fixture = join(root, 'fixtures/react-parity/consumers/upgrade');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const lock = read(join(root, 'package-lock.json')).packages;
const candidate = read(join(root, 'libs/core/package.json')).version;
const lanes = ['react', ...SUPPORTED_ANGULAR_MAJORS.map(String)];
const { values, positionals: selected } = parseArgs({
  options: { 'warm-cache': { type: 'boolean' } },
  allowPositionals: true,
});
for (const lane of selected) assert(lanes.includes(lane), `Expected one of ${lanes}`);

function dependencies(angular) {
  const pins = (names) =>
    Object.fromEntries(names.map((name) => [name, lock['node_modules/' + name].version]));
  const peers = pins([
    '@ag-ui/client',
    '@langchain/core',
    '@langchain/langgraph-sdk',
    'rxjs',
    'zod',
  ]);
  if (!angular)
    return {
      ...peers,
      ...pins(['react', 'react-dom', '@types/react', '@types/react-dom', 'typescript']),
    };
  const { dependencies, devDependencies } = angular;
  return {
    ...peers,
    ...pins(['marked', 'tslib']),
    ...Object.fromEntries(
      [
        '@angular/common',
        '@angular/compiler',
        '@angular/core',
        '@angular/platform-browser',
        '@angular/router',
      ].map((name) => [name, dependencies[name]])
    ),
    '@angular/compiler-cli': devDependencies['@angular/compiler-cli'],
    typescript: devDependencies.typescript,
  };
}

function install(dir, packages, version) {
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ private: true, type: 'module', dependencies: packages })
  );
  const mode = values['warm-cache'] ? '--prefer-offline' : '--offline';
  runConsumer(
    'npm',
    ['install', mode, '--ignore-scripts', '--no-audit', '--no-fund', '--strict-peer-deps'],
    dir
  );
  runConsumer('npm', ['ls', '@json-render/core', '--all'], dir);
  const installed = read(join(dir, 'package-lock.json')).packages;
  for (const [path, entry] of Object.entries(installed)) {
    const name = path.split('node_modules/').at(-1);
    if (name !== '@json-render/core' && !name.startsWith('@threadplane/')) continue;
    assert.equal(path, 'node_modules/' + name, `Duplicate ${name}`);
    assert.equal(entry.version, name === '@json-render/core' ? packages[name] : version, path);
    if (name.startsWith('@threadplane/') && version !== '0.4.0')
      assert.match(entry.resolved, /^file:.*\.tgz$/, path);
  }
}

function upgrade(dir, lane, packed) {
  const angular = ANGULAR_LANES[lane];
  const framework = angular ? 'angular' : 'react';
  const app = angular ? 'angular.ts' : 'react.tsx';
  const peers = dependencies(angular);
  const names = [framework, 'core', 'content', 'a2ui', 'ag-ui', 'langgraph'];
  if (angular) names.push('telemetry');
  const sdk = (versions) =>
    Object.fromEntries(
      names.map((name) => {
        const id = '@threadplane/' + name;
        return [id, versions ? versions[id] : '0.4.0'];
      })
    );
  const copy = (file, dest = file) => copyFileSync(join(fixture, file), join(dir, dest));
  console.log(`\n${framework} ${angular?.major ?? peers.react}: 0.4.0 → ${candidate}`);
  mkdirSync(dir);
  copy(app);
  copy('trip.ts');
  copy('verify.mjs');
  copy('stable.ts', 'contract.ts');
  writeFileSync(join(dir, 'renderer.ts'), `export * from '@threadplane/${framework}/a2ui';\n`);
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        skipLibCheck: false,
        types: [],
        target: 'ES2022',
        lib: ['ES2022', 'DOM', 'ESNext.Disposable'],
        module: 'ESNext',
        moduleResolution: 'bundler',
        experimentalDecorators: true,
        jsx: 'react-jsx',
        outDir: 'out',
      },
      angularCompilerOptions: { strictTemplates: true },
      files: [app, 'trip.ts'],
    })
  );
  install(dir, { ...peers, ...sdk(), '@json-render/core': '0.16.0' }, '0.4.0');
  const compiler = angular
    ? join(
        'node_modules/@angular/compiler-cli',
        read(join(dir, 'node_modules/@angular/compiler-cli/package.json')).bin.ngc
      )
    : 'node_modules/typescript/bin/tsc';
  const check = (stage) => {
    const result = spawnSync(process.execPath, [compiler, '-p', 'tsconfig.json'], {
      cwd: dir,
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    const diagnostics = stripVTControlCharacters(result.stdout + result.stderr);
    if (stage === 'unchanged') {
      assert.notEqual(result.status, 0, 'The old source should require migration');
      assert.match(diagnostics, /has no exported member.*a2uiClientCapabilities/);
      assert.match(diagnostics, /Property 'presentation' is missing/);
      assert.doesNotMatch(diagnostics, /Cannot find module/);
      return;
    }
    assert.equal(result.status, 0, diagnostics);
    runConsumer(process.execPath, ['verify.mjs', framework, stage], dir);
  };
  check('stable');
  names.push('answer-ui');
  install(dir, { ...peers, ...sdk(packed), '@json-render/core': '0.24.0' }, candidate);
  check('unchanged');
  copy('upgraded.ts', 'contract.ts');
  check('upgraded');
  console.log(`Passed ${framework} ${angular?.major ?? peers.react} with both adapters.`);
}

const temporary = mkdtempSync(join(tmpdir(), 'threadplane-upgrade-'));
try {
  const matrix = selected.length ? selected : lanes;
  const hosts = matrix.map((lane) => (ANGULAR_LANES[lane] ? 'angular' : 'react'));
  const packed = packLocalArtifacts(root, temporary, [...hosts, 'ag-ui', 'langgraph', 'a2ui']);
  for (const lane of matrix) upgrade(join(temporary, lane), lane, packed);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
