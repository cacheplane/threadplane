import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  chmodSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as presentation from './markdown-presentation-build.mjs';
import {
  selectPresentationLock,
  canonicalVendorGraph,
  derivePresentationConsumer,
  assertPresentationInstallation,
} from './markdown-presentation-build.mjs';

// The content manifest pin, so fixtures track the repository lockfile across bumps.
const lockedPartialMarkdown = JSON.parse(
  readFileSync(new URL('../../libs/content/package.json', import.meta.url))
).dependencies['@cacheplane/partial-markdown'];

const pkg = (version = '1.0.0', fields = {}) => ({
  version,
  resolved: 'https://registry.npmjs.org/example.tgz',
  integrity: 'sha512-example',
  ...fields,
});
const lock = (packages) => ({
  lockfileVersion: 3,
  packages: { '': {}, ...packages },
});
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value));

test('native presentation uses the installed application builder with strict real templates and TSX', () => {
  assert.equal(typeof presentation.presentationConfiguration, 'function');
  const { workspace, typescript } = presentation.presentationConfiguration();
  const build = workspace.projects.presentation.architect.build;
  assert.equal(build.builder, '@angular/build:application');
  assert.equal(build.options.browser, 'presentation.tsx');
  assert.equal(build.options.deployUrl, '/presentation-assets/');
  assert.equal(build.options.statsJson, true);
  assert.equal(typescript.angularCompilerOptions.strictTemplates, true);
  assert.equal(typescript.compilerOptions.skipLibCheck, false);
  assert.equal(typescript.compilerOptions.paths, undefined);
  assert.equal(typescript.compilerOptions.jsx, 'react-jsx');
});

test('strict template negative proof rejects resolution failures and requires the actual snapshot diagnostics', () => {
  assert.equal(typeof presentation.assertTemplateDiagnostic, 'function');
  presentation.assertTemplateDiagnostic(
    'missing',
    "NG8008: Required input 'snapshot' from component MarkdownComponent must be specified."
  );
  presentation.assertTemplateDiagnostic(
    'wrong',
    "TS2322: Type 'string' is not assignable to type 'MarkdownSnapshot'."
  );
  for (const diagnostic of [
    'Cannot find module @threadplane/angular/markdown',
    'Build failed',
    '',
  ])
    assert.throws(() =>
      presentation.assertTemplateDiagnostic('missing', diagnostic)
    );
});

for (const profile of ['a2ui-surfaces', 'render-state', 'react-readiness']) {
  test(`explicit ${profile} reader preserves generic asset checks without Markdown inputs`, (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'separate-presentation-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const output = join(directory, 'consumer/presentation-output/browser');
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, 'index.html'), `<p>${profile}</p>`);
    writeFileSync(join(output, 'main.js'), 'export {};');
    const outputs = ['index.html', 'main.js'].map(path => ({
      path: 'presentation-output/browser/' + path,
      sha256: createHash('sha256').update(readFileSync(join(output, path))).digest('hex'),
    }));
    const proof = {
      presentation: { shell: outputs[0].path, outputs, assets: [outputs[1]] },
      frozen: outputs.map(record => ({ ...record, path: 'consumer/' + record.path })),
    };
    const options = { profile };
    assert.equal(presentation.readPresentation(directory, proof, options).shell.toString(), `<p>${profile}</p>`);
    // An untrusted proof cannot downgrade the default or an explicit Markdown caller.
    const forged = structuredClone(proof);
    forged.profile = profile;
    forged.presentation.profile = profile;
    for (const markdown of [undefined, { profile: 'markdown' }])
      assert.throws(() => presentation.readPresentation(directory, forged, markdown), /Required default transcript input/);
    const missing = structuredClone(proof);
    missing.frozen.pop();
    assert.throws(() => presentation.readPresentation(directory, missing, options), /frozen/);
    const omitted = structuredClone(proof);
    omitted.presentation.outputs.pop();
    assert.throws(() => presentation.readPresentation(directory, omitted, options), /outputs/);
    const traversal = structuredClone(proof);
    traversal.presentation.assets[0].path = 'presentation-output/browser/../browser/main.js';
    assert.throws(() => presentation.readPresentation(directory, traversal, options), /path/);
    writeFileSync(join(output, 'main.js'), 'tampered');
    assert.throws(() => presentation.readPresentation(directory, proof, options), /outputs|bytes/);
  });
}

test('reader rejects unknown trusted profiles and retains owner-only compatibility', () => {
  for (const profile of ['markdown', 'a2ui-surfaces', 'render-state', 'react-readiness'])
    assert.equal(presentation.readPresentation('/not-read', {}, { profile }), undefined);
  assert.equal(presentation.readPresentation('/not-read', {}), undefined);
  for (const profile of ['unknown', '', null])
    assert.throws(() => presentation.readPresentation('/not-read', {}, { profile }), /profile/);
});

test('frozen presentation requires all outputs and rejects missing, tampered and traversal records', (t) => {
  assert.equal(typeof presentation.readPresentation, 'function');
  const directory = mkdtempSync(
    join(tmpdir(), 'markdown-frozen-presentation-')
  );
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, 'consumer/presentation-output/browser');
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'index.html'), '<html>generated</html>');
  writeFileSync(join(output, 'main.js'), 'export {};');
  writeFileSync(join(output, 'default-transcript-chat.css'), '.tp-chat-list{}');
  const record = (path) => ({
    path: 'presentation-output/browser/' + path,
    sha256: createHash('sha256')
      .update(readFileSync(join(output, path)))
      .digest('hex'),
  });
  const outputs = ['default-transcript-chat.css', 'index.html', 'main.js'].map(record);
  const stylesheetInput = {
    path: 'node_modules/@threadplane/react/src/chat/styles.css',
    sha256: outputs[0].sha256,
  };
  const installed = join(directory, 'consumer', stylesheetInput.path);
  mkdirSync(join(installed, '..'), { recursive: true });
  writeFileSync(installed, readFileSync(join(output, 'default-transcript-chat.css')));
  const proof = {
    presentation: {
      shell: outputs[1].path,
      outputs,
      assets: [outputs[0], outputs[2]],
      inputs: [
        'presentation-default-transcript.tsx',
        'node_modules/@threadplane/content/src/messages/create-message-content.js',
        ...['message-list', 'citations'].map(
          (name) => `node_modules/@threadplane/react/src/chat/${name}.js`
        ),
      ],
      types: [
        'node_modules/@threadplane/content/src/messages/create-message-content.d.ts',
        ...['message-list', 'citations'].map(
          (name) => `node_modules/@threadplane/react/src/chat/${name}.d.ts`
        ),
      ].map((path) => ({ path })),
      inputHashes: [stylesheetInput],
      stylesheet: { input: stylesheetInput, output: outputs[0] },
    },
    frozen: [...outputs, stylesheetInput].map((r) => ({ ...r, path: 'consumer/' + r.path })),
  };
  assert.equal(
    presentation.readPresentation(directory, proof).shell.toString(),
    '<html>generated</html>'
  );
  for (const mutate of [
    (p) => {
      p.presentation.inputs.pop();
    },
    (p) => {
      p.presentation.types.pop();
    },
    (p) => {
      delete p.presentation.stylesheet;
    },
    (p) => {
      p.presentation.stylesheet.input.sha256 = 'changed';
    },
    (p) => {
      p.presentation.inputHashes = [];
    },
    (p) => {
      p.presentation.outputs.shift();
    },
    (p) => {
      p.frozen.pop();
    },
  ]) {
    const malformed = structuredClone(proof);
    mutate(malformed);
    assert.throws(
      () => presentation.readPresentation(directory, malformed),
      /input|stylesheet|Stylesheet/
    );
    malformed.profile = 'a2ui-surfaces';
    malformed.presentation.profile = 'a2ui-surfaces';
    assert.throws(
      () => presentation.readPresentation(directory, malformed, { profile: 'markdown' }),
      /input|stylesheet|Stylesheet/
    );
  }
  const missing = structuredClone(proof);
  missing.frozen.splice(2, 1);
  assert.throws(
    () => presentation.readPresentation(directory, missing),
    /frozen/
  );
  const omitted = structuredClone(proof);
  omitted.presentation.outputs.pop();
  assert.throws(
    () => presentation.readPresentation(directory, omitted),
    /outputs/
  );
  const traversal = structuredClone(proof);
  traversal.presentation.assets[1].path =
    'presentation-output/browser/../browser/main.js';
  assert.throws(
    () => presentation.readPresentation(directory, traversal),
    /path/
  );
  writeFileSync(installed, 'changed installed stylesheet');
  assert.throws(() => presentation.readPresentation(directory, proof), /stylesheet bytes/);
  writeFileSync(installed, readFileSync(join(output, 'default-transcript-chat.css')));
  writeFileSync(join(output, 'main.js'), 'tampered');
  assert.throws(
    () => presentation.readPresentation(directory, proof),
    /outputs|bytes/
  );
});
const fixture = () =>
  lock({
    'node_modules/a': pkg('1.0.0', { dependencies: { b: '^1.0.0' } }),
    'node_modules/b': pkg('1.0.0', { dependencies: { a: '^1.0.0' } }),
  });

test('selects exact root seeds despite earlier nested versions; never mutates root lock', () => {
  const root = lock({
    'node_modules/other/node_modules/a': pkg('2.0.0'),
    ...fixture().packages,
  });
  const before = JSON.stringify(root);
  const selected = selectPresentationLock(root, ['a']);
  assert.deepEqual(Object.keys(selected).sort(), [
    'node_modules/a',
    'node_modules/b',
  ]);
  assert.equal(selected['node_modules/a'].version, '1.0.0');
  assert.equal(JSON.stringify(root), before);
  delete root.packages['node_modules/a'];
  assert.throws(
    () => selectPresentationLock(root, ['a']),
    /Missing.*node_modules\/a/
  );
});

test('fails on missing required dependency and peer', () => {
  for (const edge of ['dependencies', 'peerDependencies']) {
    const root = lock({
      'node_modules/a': pkg('1.0.0', { [edge]: { missing: '*' } }),
    });
    assert.throws(
      () => selectPresentationLock(root, ['a']),
      /Missing.*missing/
    );
  }
});

test('does not seed optional peers merely installed elsewhere', () => {
  const root = lock({
    'node_modules/a': pkg('1.0.0', {
      peerDependencies: { optional: '*' },
      peerDependenciesMeta: { optional: { optional: true } },
    }),
    'node_modules/optional': pkg(),
  });
  assert.deepEqual(Object.keys(selectPresentationLock(root, ['a'])), [
    'node_modules/a',
  ]);
});

test('preserves all optional native platform records and their closure verbatim', () => {
  const root = lock({
    'node_modules/a': pkg('1.0.0', {
      optionalDependencies: { linux: '1.0.0', mac: '1.0.0' },
    }),
    'node_modules/linux': pkg('1.0.0', {
      optional: true,
      os: ['linux'],
      cpu: ['x64'],
      libc: ['musl'],
      dependencies: { child: '1.0.0' },
    }),
    'node_modules/mac': pkg('1.0.0', {
      optional: true,
      os: ['darwin'],
      cpu: ['arm64'],
    }),
    'node_modules/child': pkg('1.0.0', { optional: true }),
  });
  assert.deepEqual(
    selectPresentationLock(root, ['a']),
    Object.fromEntries(Object.entries(root.packages).filter(([path]) => path))
  );
});

test('cycles retain every required edge', () => {
  assert.deepEqual(canonicalVendorGraph(fixture(), ['a']), [
    { name: 'a', version: '1.0.0', dependencies: { b: '1.0.0' } },
    { name: 'b', version: '1.0.0', dependencies: { a: '1.0.0' } },
  ]);
});

test('conflicting owner resolutions survive canonicalization', () => {
  const root = fixture();
  root.packages['node_modules/b/node_modules/a'] = pkg('1.2.0');
  assert.deepEqual(canonicalVendorGraph(root, ['a']), [
    { name: 'a', version: '1.0.0', dependencies: { b: '1.0.0' } },
    { name: 'a', version: '1.2.0', dependencies: {} },
    { name: 'b', version: '1.0.0', dependencies: { a: '1.2.0' } },
  ]);
});

test('canonicalization tolerates duplicate physical records only with all the same edges', () => {
  const root = fixture();
  root.packages['node_modules/b/node_modules/a'] = structuredClone(
    root.packages['node_modules/a']
  );
  assert.equal(canonicalVendorGraph(root, ['a']).length, 2);
  root.packages['node_modules/b/node_modules/a'].dependencies = {};
  assert.equal(canonicalVendorGraph(root, ['a']).length, 3);
});

function consumerFixture(
  t,
  {
    // `@threadplane/angular` requires a2ui and telemetry for its chat UI.
    projects = ['content', 'core', 'react', 'angular', 'a2ui', 'telemetry'],
    manifests = {},
    root = fixture(),
  } = {}
) {
  const temporary = mkdtempSync(join(tmpdir(), 'markdown-install-test-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const consumer = join(temporary, 'consumer');
  mkdirSync(consumer);
  const tarballs = {};
  for (const project of projects) {
    const directory = join(temporary, project, 'package');
    mkdirSync(directory, { recursive: true });
    writeJson(join(directory, 'package.json'), {
      name: '@threadplane/' + project,
      version: '0.0.1',
      dependencies:
        project === 'content'
          ? { a: '^1.0.0' }
          : project === 'a2ui'
          ? {}
          : project === 'telemetry'
          ? { '@threadplane/core': '0.0.1' }
          : { '@threadplane/content': '0.0.1' },
      ...manifests[project],
    });
    writeFileSync(join(directory, 'index.js'), 'export {};');
    const tarball = join(temporary, project + '.tgz');
    execFileSync('tar', [
      '-czf',
      tarball,
      '-C',
      join(temporary, project),
      'package',
    ]);
    tarballs['@threadplane/' + project] = 'file:' + tarball;
    const installed = join(consumer, 'node_modules/@threadplane', project);
    mkdirSync(installed, { recursive: true });
    execFileSync('tar', [
      '-xzf',
      tarball,
      '--strip-components=1',
      '-C',
      installed,
    ]);
  }
  for (const [path, record] of Object.entries(root.packages).filter(
    ([path]) => path
  )) {
    mkdirSync(join(consumer, path), { recursive: true });
    writeJson(join(consumer, path, 'package.json'), {
      ...record,
      name: path.split('node_modules/').at(-1),
    });
  }
  return { root, tarballs, consumer };
}

const a2uiFixture = (t, changes = {}) => consumerFixture(t, {
  projects: ['content', 'core', 'react', 'angular', 'a2ui', 'telemetry'],
  root: lock({ ...fixture().packages, ...Object.fromEntries(presentation.presentationSeeds.map(name => ['node_modules/' + name, pkg('1.0.0', name === '@angular/build' ? { dependencies: { a: '^1.0.0' } } : {})])) }),
  manifests: {
    content: { dependencies: { a: '^1.0.0' }, peerDependencies: { '@threadplane/a2ui': '^0.3.2' }, peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } } },
    a2ui: { version: '0.3.2', dependencies: {} },
    ...changes.manifests,
  },
});
const deriveA2ui = input => derivePresentationConsumer(input.root, input.tarballs, presentation.presentationSeeds, 'a2ui-surfaces');
const renderStateSeeds = [...presentation.presentationSeeds];
const renderStateFixture = (t) => consumerFixture(t, {
  root: lock({ ...fixture().packages, ...Object.fromEntries(renderStateSeeds.map(name => ['node_modules/' + name, pkg('1.0.0', name === '@angular/build' ? {dependencies:{a:'^1.0.0'}} : {})])) }),
});
test('render-state has a separate exact mixed six-artifact profile without backend SDK', (t) => {
  const input = renderStateFixture(t), before = JSON.stringify(input.root);
  assert.deepEqual(presentation.renderStatePresentationSeeds, renderStateSeeds);
  assert.ok(Object.isFrozen(presentation.renderStatePresentationSeeds));
  const derived = derivePresentationConsumer(input.root, input.tarballs, renderStateSeeds, 'render-state');
  assert.equal(derived.profile, 'render-state');
  assert.equal(Object.keys(derived.artifacts).length, 6);
  assert.ok(derived.lock.packages['node_modules/@json-render/core']);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.equal(JSON.stringify(input.root), before);
  for (const name of Object.keys(input.tarballs)) {
    const missing = {...input.tarballs}; delete missing[name];
    assert.throws(() => derivePresentationConsumer(input.root, missing, renderStateSeeds, 'render-state'), /Exactly six render-state/);
  }
  for (const seeds of [renderStateSeeds.slice(1), [...renderStateSeeds, renderStateSeeds[0]]])
    assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, seeds, 'render-state'), /Exactly 23 selected render-state seeds/);
});
for (const name of ['@langchain/langgraph-sdk', '@ag-ui/client', 'openai'])
  test('render-state rejects selected and installed unrelated package ' + name, (t) => {
    const input = renderStateFixture(t);
    const derived = derivePresentationConsumer(input.root, input.tarballs, renderStateSeeds, 'render-state');
    const path = 'node_modules/' + name;
    input.root.packages[path] = pkg();
    input.root.packages['node_modules/@angular/build'].dependencies = {[name]: '*'};
    assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, renderStateSeeds, 'render-state'), /Unexpected/);
    mkdirSync(join(input.consumer, path), {recursive: true});
    writeJson(join(input.consumer, path, 'package.json'), {name,version:'1.0.0'});
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected/);
  });
test('A2UI surfaces selects exact mixed native roots and six artifacts without changing root bytes', (t) => {
  const input = a2uiFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveA2ui(input);
  assert.deepEqual(presentation.a2uiSurfacesPresentationSeeds, presentation.presentationSeeds);
  assert.ok(Object.isFrozen(presentation.a2uiSurfacesPresentationSeeds));
  assert.equal(derived.profile, 'a2ui-surfaces');
  assert.deepEqual(Object.keys(derived.manifest.dependencies).sort(), [...presentation.presentationSeeds, ...Object.keys(input.tarballs)].sort());
  assert.equal(derived.graph.find(record => record.name === '@threadplane/content').dependencies['@threadplane/a2ui'], '0.3.2');
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.equal(JSON.stringify(input.root), before);
  for (const name of presentation.presentationSeeds)
    assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, presentation.presentationSeeds.filter(seed => seed !== name), 'a2ui-surfaces'), /selected A2UI surfaces seeds required/);
  assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, [...presentation.presentationSeeds, 'typescript'], 'a2ui-surfaces'), /selected A2UI surfaces seeds required/);
});
test('A2UI surfaces fails closed on absent, wrong, mismatched, tampered or leaking artifacts', (t) => {
  const input = a2uiFixture(t);
  const derived = deriveA2ui(input);
  const missing = { ...input.tarballs }; delete missing['@threadplane/a2ui'];
  assert.throws(() => deriveA2ui({ ...input, tarballs: missing }), /six A2UI surfaces tarballs required/);
  assert.throws(() => deriveA2ui({ ...input, tarballs: { ...input.tarballs, '@threadplane/a2ui': input.tarballs['@threadplane/core'] } }), /identity|name/);
  assert.throws(() => deriveA2ui(a2uiFixture(t, { manifests: { a2ui: { version: '0.2.0', dependencies: {} } } })), /does not satisfy/);
  assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, [], 'a2ui-unknown'), /Unknown presentation profile/);
  const withoutTelemetry = { ...input.tarballs }; delete withoutTelemetry['@threadplane/telemetry'];
  assert.throws(() => derivePresentationConsumer(input.root, withoutTelemetry, presentation.presentationSeeds, 'markdown'), /six Markdown foundation tarballs required/);
  const corrupt = structuredClone(derived); corrupt.lock.packages['node_modules/@threadplane/a2ui'].integrity = 'sha512-wrong';
  assert.throws(() => assertPresentationInstallation(input.consumer, corrupt, input.tarballs), /integrity/);
  const tarball = input.tarballs['@threadplane/a2ui'].slice(5), bytes = readFileSync(tarball);
  writeFileSync(tarball, 'tampered');
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /integrity/);
  writeFileSync(tarball, bytes);
  writeFileSync(join(input.consumer, 'node_modules/@threadplane/a2ui/index.js'), 'changed');
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /bytes equal/);
});
for (const name of ['@langchain/langgraph-sdk', '@ag-ui/client', 'openai', '@anthropic-ai/sdk', '@threadplane/langgraph']) {
  test(`A2UI surfaces rejects selected and installed backend leakage ${name}`, (t) => {
    const input = a2uiFixture(t);
    const derived = deriveA2ui(input);
    input.root.packages['node_modules/@angular/build'].dependencies = { [name]: '^1.0.0' };
    input.root.packages['node_modules/' + name] = pkg();
    assert.throws(() => deriveA2ui(input), /Unexpected (backend SDK|local package)/);
    const directory = join(input.consumer, 'node_modules', name); mkdirSync(directory, { recursive: true });
    writeJson(join(directory, 'package.json'), { name, version: '1.0.0' });
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected (backend SDK|local package)/);
  });
}

test('selected A2UI feature declarations compile strictly only with the selected protocol artifact', (t) => {
  const input = a2uiFixture(t, { manifests: {
    content: { dependencies: {}, peerDependencies: { '@threadplane/a2ui': '^0.3.2' }, peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } }, exports: { './a2ui': { types: './index.d.ts', default: './index.js' } } },
    a2ui: { version: '0.3.2', dependencies: {}, exports: { '.': { types: './index.d.ts', default: './index.js' } } },
  } });
  for (const [name, declarations] of Object.entries({
    content: "import type { A2uiMessage } from '@threadplane/a2ui'; export declare function createA2uiSurfaces(): { apply(message: A2uiMessage): void };",
    a2ui: "export interface A2uiMessage { surfaceId: string }",
  })) {
    const original = join(input.consumer, '..', name, 'package');
    writeFileSync(join(original, 'index.d.ts'), declarations);
    writeFileSync(join(input.consumer, 'node_modules/@threadplane', name, 'index.d.ts'), declarations);
    execFileSync('tar', ['-czf', input.tarballs['@threadplane/' + name].slice(5), '-C', join(original, '..'), 'package']);
  }
  const derived = deriveA2ui(input);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  writeFileSync(join(input.consumer, 'index.ts'), "import { createA2uiSurfaces } from '@threadplane/content/a2ui'; createA2uiSurfaces().apply({ surfaceId: 'selected' });");
  writeJson(join(input.consumer, 'tsconfig.json'), { compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, skipLibCheck: false, noEmit: true, types: [] }, files: ['index.ts'] });
  const compile = () => execFileSync(process.execPath, [new URL('../../node_modules/typescript/bin/tsc', import.meta.url).pathname, '-p', 'tsconfig.json'], { cwd: input.consumer, encoding: 'utf8', stdio: 'pipe' });
  compile();
  rmSync(join(input.consumer, 'node_modules/@threadplane/a2ui'), { recursive: true });
  assert.throws(compile, error => /TS2307.*@threadplane\/a2ui/.test(error.stdout));
});
for (const field of ['version', 'peerDependencies', 'peerDependenciesMeta']) {
  test(`A2UI selected installation rejects changed ${field} metadata`, (t) => {
    const input = a2uiFixture(t);
    const derived = deriveA2ui(input);
    const path = join(input.consumer, 'node_modules/@threadplane/content/package.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    manifest[field] = field === 'version' ? '9.0.0' : {};
    writeJson(path, manifest);
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /bytes equal/);
  });
}

const reactSeeds = [
  '@json-render/core',
  '@pretable/core',
  '@cacheplane/json-stream',
  '@cacheplane/partial-markdown',
  '@langchain/langgraph-sdk',
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  '@types/node',
  'typescript',
  'vite',
];
const reactRoot = () =>
  lock({
    ...fixture().packages,
    ...Object.fromEntries(
      reactSeeds.map((name) => ['node_modules/' + name, pkg()])
    ),
    'node_modules/@langchain/langgraph-sdk': pkg('1.0.0', {
      dependencies: { '@langchain/protocol': '^1.0.0' },
      peerDependencies: { '@langchain/core': '^1.0.0' },
    }),
    'node_modules/@langchain/protocol': pkg(),
    'node_modules/@langchain/core': pkg(),
    'node_modules/vite': pkg('1.0.0', {
      dependencies: { a: '^1.0.0' },
      optionalDependencies: { 'platform-binary': '1.0.0' },
    }),
    'node_modules/platform-binary': pkg('1.0.0', {
      optional: true,
      os: ['linux'],
      cpu: ['x64'],
    }),
    'node_modules/b/node_modules/a': pkg('1.2.0'),
  });
const reactManifests = {
  langgraph: {
    dependencies: {
      '@threadplane/core': '0.0.1',
      '@langchain/langgraph-sdk': '^1.0.0',
    },
  },
};
const reactFixture = (t, changes = {}) =>
  consumerFixture(t, {
    projects: ['content', 'core', 'react', 'langgraph'],
    root: reactRoot(),
    manifests: reactManifests,
    ...changes,
  });
const deriveReact = (input) =>
  derivePresentationConsumer(
    input.root,
    input.tarballs,
    reactSeeds,
    'react-langgraph'
  );

const nativeA2uiFixture = (t, changes = {}) =>
  reactFixture(t, {
    projects: ['core', 'content', 'a2ui', 'react', 'langgraph'],
    manifests: {
      content: {
        dependencies: { a: '^1.0.0' },
        peerDependencies: { '@threadplane/a2ui': '^0.3.2' },
        peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } },
      },
      a2ui: { version: '0.3.2', dependencies: {} },
      langgraph: {
        dependencies: {
          '@threadplane/core': '0.0.1',
          '@langchain/langgraph-sdk': '^1.0.0',
        },
      },
    },
    ...changes,
  });
const deriveNativeA2ui = (input) =>
  derivePresentationConsumer(
    input.root,
    input.tarballs,
    reactSeeds,
    'react-native-a2ui-langgraph'
  );

test('native React A2UI profile explicitly selects five locals with the unchanged React SDK graph', (t) => {
  const input = nativeA2uiFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveNativeA2ui(input);
  assert.equal(derived.profile, 'react-native-a2ui-langgraph');
  assert.deepEqual(
    Object.keys(derived.artifacts).sort(),
    ['a2ui', 'content', 'core', 'langgraph', 'react'].map(
      (name) => '@threadplane/' + name
    )
  );
  assert.equal(
    derived.graph.find((record) => record.name === '@threadplane/content')
      .dependencies['@threadplane/a2ui'],
    '0.3.2'
  );
  assert.equal(JSON.stringify(input.root), before);
  assert.deepEqual(derived.seeds, reactSeeds);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  for (const seed of reactSeeds)
    assert.throws(
      () =>
        derivePresentationConsumer(
          input.root,
          input.tarballs,
          reactSeeds.filter((name) => name !== seed),
          'react-native-a2ui-langgraph'
        ),
      /Exactly 12 selected React seeds required/
    );
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        [...reactSeeds, 'vite'],
        'react-native-a2ui-langgraph'
      ),
    /Exactly 12 selected React seeds required/
  );
  for (const name of Object.keys(input.tarballs)) {
    const missing = { ...input.tarballs };
    delete missing[name];
    assert.throws(
      () => deriveNativeA2ui({ ...input, tarballs: missing }),
      /Exactly five native React A2UI/
    );
  }
  assert.throws(
    () =>
      deriveNativeA2ui({
        ...input,
        tarballs: {
          ...input.tarballs,
          '@threadplane/angular': input.tarballs['@threadplane/react'],
        },
      }),
    /Exactly five/
  );
  const wrong = nativeA2uiFixture(t, {
    manifests: {
      a2ui: { version: '0.2.0', dependencies: {} },
      content: {
        dependencies: {},
        peerDependencies: { '@threadplane/a2ui': '^0.3.2' },
        peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } },
      },
    },
  });
  assert.throws(() => deriveNativeA2ui(wrong), /does not satisfy/);
});

test('native React A2UI profile rejects Angular seeds, foreign providers and unselected vendor records', (t) => {
  const input = nativeA2uiFixture(t);
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        presentation.angularLanggraphPresentationSeeds,
        'react-native-a2ui-langgraph'
      ),
    /Angular|Missing locked/
  );
  for (const name of ['@angular/core', '@ag-ui/client', 'openai']) {
    const poisoned = structuredClone(input.root);
    poisoned.packages['node_modules/' + name] = pkg();
    poisoned.packages['node_modules/vite'].dependencies[name] = '*';
    assert.throws(
      () => deriveNativeA2ui({ ...input, root: poisoned }),
      /Unexpected Angular|Unexpected backend/
    );
  }
});

for (const name of [
  '@angular/core',
  '@ag-ui/client',
  '@threadplane/angular',
  'unselected-vendor',
])
  test(`native React A2UI installed revalidation rejects ${name}`, (t) => {
    const input = nativeA2uiFixture(t),
      derived = deriveNativeA2ui(input);
    const directory = join(input.consumer, 'node_modules', name);
    mkdirSync(directory, { recursive: true });
    writeJson(join(directory, 'package.json'), { name, version: '1.0.0' });
    assert.throws(
      () =>
        assertPresentationInstallation(input.consumer, derived, input.tarballs),
      /Unexpected Angular|Unexpected backend|Unexpected local|Unexpected installed record/
    );
  });

const renderReactSeeds = reactSeeds.map((name) =>
  name === '@langchain/langgraph-sdk' ? '@cacheplane/partial-json' : name
);
const renderReactRoot = () => {
  const root = reactRoot();
  for (const path of Object.keys(root.packages))
    if (path.startsWith('node_modules/@langchain/')) delete root.packages[path];
  root.packages['node_modules/@cacheplane/partial-json'] = pkg();
  return root;
};
const renderReactFixture = (t, changes = {}) =>
  consumerFixture(t, {
    projects: ['content', 'core', 'react'],
    root: renderReactRoot(),
    ...changes,
  });
const deriveRenderReact = (input, seeds = renderReactSeeds) =>
  derivePresentationConsumer(input.root, input.tarballs, seeds, 'react-render');

test('static React rendering selects three foundations and the exact parser/toolchain closure', (t) => {
  const input = renderReactFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveRenderReact(input);
  assert.deepEqual(presentation.reactRenderPresentationSeeds, renderReactSeeds);
  assert.equal(derived.profile, 'react-render');
  assert.equal(derived.manifest.overrides, undefined);
  assert.deepEqual(Object.keys(derived.manifest.dependencies).sort(),
    [...renderReactSeeds, '@threadplane/core', '@threadplane/content', '@threadplane/react'].sort());
  for (const [path, record] of Object.entries(selectPresentationLock(input.root, renderReactSeeds)))
    assert.deepEqual(derived.lock.packages[path], record);
  assert.equal(JSON.stringify(input.root), before);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.ok(!Object.keys(derived.lock.packages).some(path => /@(?:angular|langchain|ag-ui)\//.test(path)));
});

test('static React rendering rejects changed foundation or seed selections', (t) => {
  const input = renderReactFixture(t);
  for (const name of Object.keys(input.tarballs)) {
    const tarballs = { ...input.tarballs }; delete tarballs[name];
    assert.throws(() => deriveRenderReact({ ...input, tarballs }), /tarballs required/);
  }
  for (const name of ['@threadplane/angular', '@threadplane/langgraph', '@threadplane/ag-ui'])
    assert.throws(() => deriveRenderReact({ ...input, tarballs: {
      ...input.tarballs, [name]: input.tarballs['@threadplane/react'],
    }}), /tarballs required/);
  for (const name of renderReactSeeds)
    assert.throws(() => deriveRenderReact(input, renderReactSeeds.filter(seed => seed !== name)), /selected React seeds required/);
  assert.throws(() => deriveRenderReact(input, [...renderReactSeeds, 'vite']), /selected React seeds required/);
  assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, renderReactSeeds, 'render-arbitrary'), /Unknown presentation profile/);
});

for (const name of ['@angular/core', '@angular/build', '@angular-devkit/core', 'ng-packagr', '@langchain/langgraph-sdk', '@ag-ui/client', '@mastra/client-js', 'openai', '@anthropic-ai/sdk', '@threadplane/langgraph']) {
  test(`static React rendering rejects selected or installed execution package ${name}`, (t) => {
    const input = renderReactFixture(t);
    const derived = deriveRenderReact(input);
    input.root.packages['node_modules/' + name] = pkg();
    input.root.packages['node_modules/vite'].dependencies[name] = '1.0.0';
    assert.throws(() => deriveRenderReact(input), /Unexpected (?:Angular|backend SDK|local package)/);
    const installed = join(input.consumer, 'node_modules', name);
    mkdirSync(installed, { recursive: true });
    writeJson(join(installed, 'package.json'), { name, version: '1.0.0' });
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected (?:Angular|backend SDK|local package)/);
  });
}

test('static React rendering verifies installed bytes and rejects additional vendor records', (t) => {
  const input = renderReactFixture(t);
  const derived = deriveRenderReact(input);
  const module = join(input.consumer, 'node_modules/@threadplane/react/index.js');
  const original = readFileSync(module);
  writeFileSync(module, 'tampered');
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /bytes equal/);
  writeFileSync(module, original);
  const extra = join(input.consumer, 'node_modules/unselected-vendor');
  mkdirSync(extra);
  writeJson(join(extra, 'package.json'), { name: 'unselected-vendor', version: '1.0.0' });
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected installed record/);
});

const agUiReactSeeds = reactSeeds.map((name) =>
  name === '@langchain/langgraph-sdk' ? '@ag-ui/client' : name
);
const agUiReactRoot = () => {
  const root = reactRoot();
  for (const path of Object.keys(root.packages))
    if (path.startsWith('node_modules/@langchain/')) delete root.packages[path];
  root.packages['node_modules/@ag-ui/client'] = pkg('1.0.1', {
    dependencies: { '@ag-ui/core': '1.0.1', rxjs: '7.8.1' },
  });
  root.packages['node_modules/@ag-ui/core'] = pkg('1.0.1');
  root.packages['node_modules/rxjs'] = pkg('7.8.2');
  return root;
};
const agUiReactFixture = (t, changes = {}) =>
  consumerFixture(t, {
    projects: ['content', 'core', 'react', 'ag-ui'],
    root: agUiReactRoot(),
    manifests: {
      'ag-ui': {
        dependencies: {
          '@threadplane/core': '0.0.1',
          '@ag-ui/client': '1.0.1',
        },
      },
    },
    ...changes,
  });
const deriveAgUiReact = (input, seeds = agUiReactSeeds) =>
  derivePresentationConsumer(input.root, input.tarballs, seeds, 'react-ag-ui');

const nativeAgUiA2uiFixture = (t, changes = {}) => agUiReactFixture(t, {
  projects: ['core', 'content', 'a2ui', 'react', 'ag-ui'],
  manifests: {
    content: {
      dependencies: { a: '^1.0.0' },
      peerDependencies: { '@threadplane/a2ui': '^0.3.2' },
      peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } },
    },
    a2ui: { version: '0.3.2', dependencies: {} },
    'ag-ui': {
      dependencies: { '@threadplane/core': '0.0.1', '@ag-ui/client': '1.0.1' },
    },
  },
  ...changes,
});
const deriveNativeAgUiA2ui = (input, seeds = agUiReactSeeds) =>
  derivePresentationConsumer(input.root, input.tarballs, seeds, 'react-native-a2ui-ag-ui');

test('native React AG-UI A2UI selects exactly five locals and the unchanged AG-UI vendor graph', (t) => {
  const input = nativeAgUiA2uiFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveNativeAgUiA2ui(input);
  assert.equal(derived.profile, 'react-native-a2ui-ag-ui');
  assert.deepEqual(derived.seeds, presentation.reactAgUiPresentationSeeds);
  assert.deepEqual(Object.keys(derived.artifacts).sort(),
    ['a2ui', 'ag-ui', 'content', 'core', 'react'].map(name => '@threadplane/' + name));
  assert.deepEqual(derived.manifest.overrides, { rxjs: '~7.8.0' });
  assert.equal(derived.graph.find(record => record.name === '@threadplane/content')
    .dependencies['@threadplane/a2ui'], '0.3.2');
  for (const [path, record] of Object.entries(selectPresentationLock(input.root,
    agUiReactSeeds, { rxjs: '~7.8.0' }))) assert.deepEqual(derived.lock.packages[path], record);
  assert.equal(JSON.stringify(input.root), before);
  assert.ok(!Object.keys(derived.lock.packages).some(path => /@(?:angular|langchain)\//.test(path)));
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.throws(() => deriveAgUiReact(input), /tarballs required/);
  assert.throws(() => deriveNativeA2ui(input), /tarballs required/);
  for (const name of Object.keys(input.tarballs)) {
    const tarballs = { ...input.tarballs };
    delete tarballs[name];
    assert.throws(() => deriveNativeAgUiA2ui({ ...input, tarballs }), /Exactly five native React A2UI AG-UI tarballs required/);
  }
  for (const name of ['@threadplane/angular', '@threadplane/langgraph'])
    assert.throws(() => deriveNativeAgUiA2ui({ ...input, tarballs: {
      ...input.tarballs, [name]: input.tarballs['@threadplane/ag-ui'],
    } }), /tarballs required/);
  for (const seed of agUiReactSeeds)
    assert.throws(() => deriveNativeAgUiA2ui(input, agUiReactSeeds.filter(name => name !== seed)), /selected React seeds required/);
  assert.throws(() => deriveNativeAgUiA2ui(input, [...agUiReactSeeds, 'vite']), /selected React seeds required/);
  assert.throws(() => derivePresentationConsumer(input.root, input.tarballs, agUiReactSeeds,
    'react-native-a2ui-ag-ui-unreviewed'), /Unknown presentation profile/);
});

test('native React AG-UI A2UI validates the selected optional peer and supported RxJS override', (t) => {
  const wrongPeer = nativeAgUiA2uiFixture(t, { manifests: {
    content: { dependencies: {}, peerDependencies: { '@threadplane/a2ui': '^0.3.2' },
      peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } } },
    a2ui: { version: '0.2.0', dependencies: {} },
    'ag-ui': { dependencies: { '@ag-ui/client': '1.0.1' } },
  } });
  assert.throws(() => deriveNativeAgUiA2ui(wrongPeer), /does not satisfy/);
  const input = nativeAgUiA2uiFixture(t);
  input.root.packages['node_modules/rxjs'].version = '7.9.0';
  assert.throws(() => deriveNativeAgUiA2ui(input), /must satisfy ~7.8.0/);
});

for (const name of ['@angular/core', '@angular/build', '@langchain/langgraph-sdk', '@mastra/client-js', 'openai', '@anthropic-ai/sdk'])
  test(`native React AG-UI A2UI rejects selected and installed foreign package ${name}`, (t) => {
    const input = nativeAgUiA2uiFixture(t);
    const derived = deriveNativeAgUiA2ui(input);
    const poisoned = structuredClone(input.root);
    poisoned.packages['node_modules/' + name] = pkg();
    poisoned.packages['node_modules/@ag-ui/client'].dependencies[name] = '*';
    assert.throws(() => deriveNativeAgUiA2ui({ ...input, root: poisoned }), /Unexpected Angular|Unexpected backend/);
    const path = join(input.consumer, 'node_modules', name);
    mkdirSync(path, { recursive: true });
    writeJson(join(path, 'package.json'), { name, version: '1.0.0' });
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected Angular|Unexpected backend/);
  });

test('native React AG-UI A2UI revalidates exact installed graph, payload and override policy', (t) => {
  const input = nativeAgUiA2uiFixture(t), derived = deriveNativeAgUiA2ui(input);
  const missingOverride = structuredClone(derived);
  delete missingOverride.manifest.overrides;
  assert.throws(() => assertPresentationInstallation(input.consumer, missingOverride, input.tarballs));
  const wrongOverride = structuredClone(derived);
  wrongOverride.manifest.overrides.rxjs = '*';
  assert.throws(() => assertPresentationInstallation(input.consumer, wrongOverride, input.tarballs));
  const manifestPath = join(input.consumer, 'node_modules/rxjs/package.json');
  const original = readFileSync(manifestPath);
  writeJson(manifestPath, { name: 'rxjs', version: '7.9.0' });
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /does not satisfy|must satisfy|graph/);
  writeFileSync(manifestPath, original);
  const a2ui = join(input.consumer, 'node_modules/@threadplane/a2ui');
  rmSync(a2ui, { recursive: true });
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs));
});

test('native React AG-UI A2UI rejects installed protocol byte drift and extra records', (t) => {
  const input = nativeAgUiA2uiFixture(t), derived = deriveNativeAgUiA2ui(input);
  const file = join(input.consumer, 'node_modules/@threadplane/a2ui/index.js');
  const original = readFileSync(file);
  writeFileSync(file, 'tampered');
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /bytes equal/);
  writeFileSync(file, original);
  for (const name of ['@threadplane/langgraph', 'unselected-vendor']) {
    const path = join(input.consumer, 'node_modules', name);
    mkdirSync(path, { recursive: true });
    writeJson(join(path, 'package.json'), { name, version: '1.0.0' });
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected local|Unexpected installed record/);
    rmSync(path, { recursive: true });
  }
});

test('native React AG-UI A2UI installer retains profile and override and rejects lock mutation', (t) => {
  for (const mutate of [false, true]) {
    const input = installerFixture(t, mutate, nativeAgUiA2uiFixture);
    const install = () => presentation.installPresentationConsumer(input.consumer, input.root,
      input.tarballs, { seeds: agUiReactSeeds, profile: 'react-native-a2ui-ag-ui', env: input.env });
    if (mutate) assert.throws(install, /preserves derived lock bytes/);
    else {
      const proof = install();
      assert.equal(proof.profile, 'react-native-a2ui-ag-ui');
      assert.deepEqual(proof.seeds, presentation.reactAgUiPresentationSeeds);
      assert.deepEqual(JSON.parse(readFileSync(join(input.consumer, 'package.json'))).overrides, { rxjs: '~7.8.0' });
    }
  }
});

test('selected React AG-UI preserves exact native SDK and locked platform graph without Angular or LangGraph', (t) => {
  const input = agUiReactFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveAgUiReact(input);
  assert.equal(derived.profile, 'react-ag-ui');
  assert.deepEqual(presentation.reactAgUiPresentationSeeds, agUiReactSeeds);
  assert.deepEqual(
    Object.keys(derived.manifest.dependencies).sort(),
    [...agUiReactSeeds, ...Object.keys(input.tarballs)].sort()
  );
  assert.deepEqual(derived.manifest.overrides, { rxjs: '~7.8.0' });
  for (const [path, record] of Object.entries(
    selectPresentationLock(input.root, agUiReactSeeds, { rxjs: '~7.8.0' })
  ))
    assert.deepEqual(derived.lock.packages[path], record);
  assert.equal(JSON.stringify(input.root), before);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.equal(
    derived.lock.packages['node_modules/@threadplane/angular'],
    undefined
  );
  assert.equal(
    derived.lock.packages['node_modules/@threadplane/langgraph'],
    undefined
  );
  assert.ok(
    derived.graph.some(
      (record) => record.name === '@ag-ui/client' && record.version === '1.0.1'
    )
  );
});

test('React AG-UI retains only the existing RxJS override and rejects an incompatible locked version', (t) => {
  const input = agUiReactFixture(t);
  input.root.packages['node_modules/rxjs'].version = '7.9.0';
  assert.throws(() => deriveAgUiReact(input), /must satisfy ~7.8.0/);
});

test('selected React AG-UI rejects missing or extra local artifacts and changed seed selection', (t) => {
  const input = agUiReactFixture(t);
  const missing = { ...input, tarballs: { ...input.tarballs } };
  delete missing.tarballs['@threadplane/ag-ui'];
  assert.throws(() => deriveAgUiReact(missing), /tarballs required/);
  assert.throws(
    () =>
      deriveAgUiReact(
        input,
        agUiReactSeeds.filter((name) => name !== '@ag-ui/client')
      ),
    /selected React seeds required/
  );
  const extra = {
    ...input,
    tarballs: {
      ...input.tarballs,
      '@threadplane/langgraph': input.tarballs['@threadplane/ag-ui'],
    },
  };
  assert.throws(() => deriveAgUiReact(extra), /tarballs required/);
});

test('selected React AG-UI rejects unrelated backend and Angular dependency graphs', (t) => {
  for (const name of ['@langchain/langgraph-sdk', 'openai', '@angular/core']) {
    const root = agUiReactRoot();
    root.packages['node_modules/' + name] = pkg();
    root.packages['node_modules/@ag-ui/client'].dependencies[name] = '1.0.0';
    const input = agUiReactFixture(t, { root });
    assert.throws(
      () => deriveAgUiReact(input),
      /Unexpected (backend SDK|Angular package)/
    );
  }
});

test('selected React AG-UI rejects actual installed vendor and artifact byte drift', (t) => {
  const input = agUiReactFixture(t);
  const derived = deriveAgUiReact(input);
  const client = join(
    input.consumer,
    'node_modules/@ag-ui/client/package.json'
  );
  const original = readFileSync(client);
  writeJson(client, { name: '@ag-ui/client', version: '1.0.2' });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /Installed root selection/
  );
  writeFileSync(client, original);
  writeFileSync(
    join(input.consumer, 'node_modules/@threadplane/ag-ui/index.js'),
    'tampered'
  );
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /bytes equal/
  );
});

test('selected React AG-UI rejects extra installed packages outside its exact vendor graph', (t) => {
  const input = agUiReactFixture(t);
  const derived = deriveAgUiReact(input);
  const path = join(input.consumer, 'node_modules/unselected-vendor');
  mkdirSync(path);
  writeJson(join(path, 'package.json'), {
    name: 'unselected-vendor',
    version: '1.0.0',
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /Unexpected installed record/
  );
});

const angularSeeds = [
  '@cacheplane/json-stream',
  '@cacheplane/partial-json',
  '@cacheplane/partial-markdown',
  '@angular/router',
  '@json-render/core',
  '@pretable/core',
  'marked',
  'zod',
  '@angular/core',
  '@angular/common',
  '@angular/compiler',
  '@angular/platform-browser',
  'rxjs',
  'tslib',
  '@types/node',
  'typescript',
  '@angular/cli',
  '@angular/build',
  '@angular/compiler-cli',
  '@langchain/langgraph-sdk',
];
const angularRoot = () => {
  const root = reactRoot();
  for (const name of reactSeeds.filter((name) => !angularSeeds.includes(name)))
    delete root.packages['node_modules/' + name];
  for (const name of angularSeeds)
    root.packages['node_modules/' + name] ??= pkg();
  root.packages['node_modules/@angular/build'] = pkg('1.0.0', {
    dependencies: { a: '^1.0.0' },
    optionalDependencies: { 'platform-binary': '1.0.0' },
    peerDependencies: { '@angular/compiler-cli': '^1.0.0' },
  });
  return root;
};
const angularFixture = (t, changes = {}) =>
  consumerFixture(t, {
    // `@threadplane/angular` requires a2ui and telemetry for its chat UI.
    projects: ['content', 'core', 'angular', 'a2ui', 'telemetry', 'langgraph'],
    root: angularRoot(),
    manifests: {
      a2ui: { version: '0.3.2', dependencies: {} },
      telemetry: { dependencies: { '@threadplane/core': '0.0.1' } },
      angular: {
        dependencies: { '@threadplane/content': '0.0.1' },
        peerDependencies: { '@angular/core': '^1.0.0' },
      },
      langgraph: {
        dependencies: {
          '@threadplane/core': '0.0.1',
          '@langchain/langgraph-sdk': '^1.0.0',
        },
      },
    },
    ...changes,
  });
const deriveAngular = (input) =>
  derivePresentationConsumer(
    input.root,
    input.tarballs,
    angularSeeds,
    'angular-langgraph'
  );

const angularFoundationSeeds = angularSeeds.filter((name) => name !== '@langchain/langgraph-sdk');
const angularFoundationFixture = (t, changes = {}) => {
  const root = angularRoot();
  for (const path of Object.keys(root.packages))
    if (path.startsWith('node_modules/@langchain/')) delete root.packages[path];
  return angularFixture(t, { projects: ['content', 'core', 'angular', 'a2ui', 'telemetry'], root, ...changes });
};
const deriveAngularFoundation = (input, seeds = angularFoundationSeeds) =>
  derivePresentationConsumer(input.root, input.tarballs, seeds, 'angular-foundation');

for (const [profile, makeFixture, seeds] of [
  ['react-langgraph', reactFixture, reactSeeds],
  ['react-ag-ui', agUiReactFixture, agUiReactSeeds],
  ['react-render', renderReactFixture, renderReactSeeds],
  // Not the profiles that install Angular (markdown included):
  // `@threadplane/angular` selects a2ui itself, so content's optional a2ui
  // peer is satisfied there, never unselected.
]) {
  test(`${profile} retains its exact closure when content declares the unselected optional protocol peer`, (t) => {
    const input = makeFixture(t);
    const before = derivePresentationConsumer(input.root, input.tarballs, seeds, profile);
    const original = join(input.consumer, '../content/package');
    const manifest = JSON.parse(readFileSync(join(original, 'package.json'), 'utf8'));
    manifest.peerDependencies = { ...manifest.peerDependencies, '@threadplane/a2ui': '^0.3.2' };
    manifest.peerDependenciesMeta = { '@threadplane/a2ui': { optional: true } };
    writeJson(join(original, 'package.json'), manifest);
    writeJson(join(input.consumer, 'node_modules/@threadplane/content/package.json'), manifest);
    execFileSync('tar', ['-czf', input.tarballs['@threadplane/content'].slice(5), '-C', join(original, '..'), 'package']);
    const after = derivePresentationConsumer(input.root, input.tarballs, seeds, profile);
    assert.deepEqual(after.graph, before.graph);
    assert.deepEqual(Object.keys(after.lock.packages).sort(), Object.keys(before.lock.packages).sort());
    assert.deepEqual(after.manifest.dependencies, before.manifest.dependencies);
    assert.equal(after.lock.packages['node_modules/@threadplane/a2ui'], undefined);
    assertPresentationInstallation(input.consumer, after, input.tarballs);
  });
}

test('Angular foundation requires the exact root seeds and only core, content, Angular, a2ui and telemetry tarballs', (t) => {
  const input = angularFoundationFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveAngularFoundation(input);
  assert.deepEqual(presentation.angularFoundationPresentationSeeds, angularFoundationSeeds);
  assert.equal(derived.profile, 'angular-foundation');
  assert.deepEqual(Object.keys(derived.manifest.dependencies).sort(), [...angularFoundationSeeds, ...Object.keys(input.tarballs)].sort());
  assert.equal(derived.manifest.overrides['semver@7.7.4'], '7.8.6');
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  const missingOverride = structuredClone(derived);
  delete missingOverride.manifest.overrides;
  assert.throws(() => assertPresentationInstallation(input.consumer, missingOverride, input.tarballs));
  assert.equal(JSON.stringify(input.root), before);
  for (const name of angularFoundationSeeds)
    assert.throws(() => deriveAngularFoundation(input, angularFoundationSeeds.filter(seed => seed !== name)), /19 selected Angular foundation seeds required/);
  assert.throws(() => deriveAngularFoundation(input, [...angularFoundationSeeds, angularFoundationSeeds[0]]), /19 selected Angular foundation seeds required/);
  for (const name of Object.keys(input.tarballs)) {
    const tarballs = { ...input.tarballs };
    delete tarballs[name];
    assert.throws(() => deriveAngularFoundation({ ...input, tarballs }), /Angular, core, content, a2ui and telemetry tarballs required/);
  }
  for (const project of ['react', 'langgraph'])
    assert.throws(() => deriveAngularFoundation({ ...input, tarballs: { ...input.tarballs, ['@threadplane/' + project]: input.tarballs['@threadplane/core'] } }), /a2ui and telemetry tarballs required/);
});

test('Angular foundation keeps hoisted Vite and nested esbuild integrity without SDK or React', (t) => {
  const bytes = readFileSync(new URL('../../package-lock.json', import.meta.url));
  const root = JSON.parse(bytes);
  const input = angularFoundationFixture(t, { manifests: {
    content: { dependencies: { '@cacheplane/partial-markdown': lockedPartialMarkdown } },
    angular: { peerDependencies: { '@angular/core': '^21.0.0' } },
  } });
  const derived = deriveAngularFoundation({ ...input, root });
  for (const path of ['node_modules/vite', 'node_modules/@angular/build/node_modules/esbuild']) {
    assert.ok(root.packages[path]?.integrity);
    assert.deepEqual(derived.lock.packages[path], root.packages[path]);
  }
  for (const [path, record] of Object.entries(selectPresentationLock(root, angularFoundationSeeds)))
    assert.deepEqual(derived.lock.packages[path], record);
  assert.ok(!Object.keys(derived.lock.packages).some(path => /node_modules\/(?:@langchain\/|@ag-ui\/|react$|react-dom$|@types\/react)/.test(path)));
  assert.deepEqual(readFileSync(new URL('../../package-lock.json', import.meta.url)), bytes);
});

for (const name of ['react', 'react-dom', '@types/react', '@types/react-dom', '@langchain/langgraph-sdk', '@ag-ui/client', 'openai']) {
  test(`Angular foundation rejects selected and installed unrelated package ${name}`, (t) => {
    const input = angularFoundationFixture(t);
    const derived = deriveAngularFoundation(input);
    input.root.packages['node_modules/@angular/build'].dependencies[name] = '^1.0.0';
    input.root.packages['node_modules/' + name] = pkg();
    assert.throws(() => deriveAngularFoundation(input), /Unexpected (React package|backend SDK)/);
    const directory = join(input.consumer, 'node_modules', name);
    mkdirSync(directory, { recursive: true });
    writeJson(join(directory, 'package.json'), { name, version: '1.0.0' });
    assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /Unexpected (React package|backend SDK)/);
  });
}

test('Angular foundation rejects missing locked dependencies and changed installed artifact bytes', (t) => {
  const input = angularFoundationFixture(t);
  const derived = deriveAngularFoundation(input);
  delete input.root.packages['node_modules/a'];
  assert.throws(() => deriveAngularFoundation(input), /Missing locked dependency a/);
  writeFileSync(join(input.consumer, 'node_modules/@threadplane/angular/index.js'), 'tampered');
  assert.throws(() => assertPresentationInstallation(input.consumer, derived, input.tarballs), /bytes equal/);
});

test('A2UI surfaces installer preserves exact profile and seeds and rejects child lock mutation', (t) => {
  const input = installerFixture(t, false, a2uiFixture);
  const options = { seeds: presentation.a2uiSurfacesPresentationSeeds, profile: 'a2ui-surfaces', env: input.env };
  const proof = presentation.installPresentationConsumer(input.consumer, input.root, input.tarballs, options);
  assert.equal(proof.profile, 'a2ui-surfaces');
  assert.deepEqual(proof.seeds, presentation.presentationSeeds);
  const mutated = installerFixture(t, true, a2uiFixture);
  assert.throws(() => presentation.installPresentationConsumer(mutated.consumer, mutated.root, mutated.tarballs, { ...options, env: mutated.env }), /lock bytes/);
});

test('Angular foundation installer preserves its exact profile and rejects child lock mutation', (t) => {
  const input = installerFixture(t, false, angularFoundationFixture);
  const proof = presentation.installPresentationConsumer(input.consumer, input.root, input.tarballs, { seeds: angularFoundationSeeds, profile: 'angular-foundation', env: input.env });
  assert.equal(proof.profile, 'angular-foundation');
  assert.deepEqual(proof.seeds, angularFoundationSeeds);
  const mutated = installerFixture(t, true, angularFoundationFixture);
  assert.throws(() => presentation.installPresentationConsumer(mutated.consumer, mutated.root, mutated.tarballs, { seeds: angularFoundationSeeds, profile: 'angular-foundation', env: mutated.env }), /lock bytes/);
});

for (const framework of ['react', 'angular']) {
  test(`selected ${framework} consumer retains the current content JSON parser dependency`, (t) => {
    const root = JSON.parse(
      readFileSync(new URL('../../package-lock.json', import.meta.url))
    );
    const content = JSON.parse(
      readFileSync(new URL('../../libs/content/package.json', import.meta.url))
    );
    const input = (framework === 'react' ? reactFixture : angularFixture)(t, {
      manifests: {
        content: { dependencies: content.dependencies },
        [framework]: {
          peerDependencies:
            framework === 'react'
              ? { react: '^19.2.4' }
              : { '@angular/core': '^21.0.0' },
        },
        langgraph: {
          dependencies: {
            '@threadplane/core': '0.0.1',
            '@langchain/langgraph-sdk': '^1.10.0',
          },
        },
      },
    });
    const derived = derivePresentationConsumer(
      root,
      input.tarballs,
      framework === 'react'
        ? presentation.reactLanggraphPresentationSeeds
        : presentation.angularLanggraphPresentationSeeds,
      `${framework}-langgraph`
    );
    assert.deepEqual(
      derived.lock.packages['node_modules/@cacheplane/json-stream'],
      root.packages['node_modules/@cacheplane/json-stream']
    );
    assert.equal(
      derived.graph.find(({ name }) => name === '@threadplane/content')
        .dependencies['@cacheplane/json-stream'],
      '0.1.2'
    );
  });
}

for (const profile of ['markdown', 'react-langgraph']) {
  test(`${profile} consumer retains the current React render engine dependency`, (t) => {
    const root = JSON.parse(
      readFileSync(new URL('../../package-lock.json', import.meta.url))
    );
    const react = JSON.parse(
      readFileSync(new URL('../../libs/react/package.json', import.meta.url))
    );
    const content = JSON.parse(
      readFileSync(new URL('../../libs/content/package.json', import.meta.url))
    );
    const input = (profile === 'markdown' ? consumerFixture : reactFixture)(t, {
      manifests: {
        content: { dependencies: content.dependencies },
        react: {
          dependencies: {
            '@json-render/core': react.dependencies['@json-render/core'],
          },
          peerDependencies: { react: '^19.2.4' },
        },
        angular: { peerDependencies: { '@angular/core': '^21.0.0' } },
        langgraph: {
          dependencies: {
            '@threadplane/core': '0.0.1',
            '@langchain/langgraph-sdk': '^1.10.0',
          },
        },
      },
    });
    const derived = derivePresentationConsumer(
      root,
      input.tarballs,
      profile === 'markdown'
        ? presentation.presentationSeeds
        : presentation.reactLanggraphPresentationSeeds,
      profile
    );
    assert.deepEqual(
      derived.lock.packages['node_modules/@json-render/core'],
      root.packages['node_modules/@json-render/core']
    );
    assert.equal(
      derived.graph.find(({ name }) => name === '@threadplane/react')
        .dependencies['@json-render/core'],
      root.packages['node_modules/@json-render/core'].version
    );
  });
}

test('selected Angular profile derives the exact local closure, seeds and physical lock records without root mutation', (t) => {
  const input = angularFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveAngular(input);
  assert.deepEqual(
    presentation.angularLanggraphPresentationSeeds,
    angularSeeds
  );
  assert.equal(derived.profile, 'angular-langgraph');
  assert.equal(derived.manifest.name, 'owned-angular-langgraph-consumer');
  assert.deepEqual(
    Object.keys(derived.manifest.dependencies).sort(),
    [...angularSeeds, ...Object.keys(input.tarballs)].sort()
  );
  assert.equal(derived.manifest.overrides['rolldown@1.0.0-rc.4'], '1.5.1');
  for (const [path, record] of Object.entries(
    selectPresentationLock(input.root, angularSeeds)
  ))
    assert.deepEqual(derived.lock.packages[path], record);
  assert.equal(JSON.stringify(input.root), before);
  assert.equal(
    derived.lock.packages['node_modules/@threadplane/react'],
    undefined
  );
  assert.ok(
    derived.graph.some(
      (record) => record.name === 'a' && record.version === '1.2.0'
    )
  );
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
});

test('selected Angular uses the repository-locked Angular toolchain and SDK closure without React', (t) => {
  const bytes = readFileSync(
    new URL('../../package-lock.json', import.meta.url)
  );
  const root = JSON.parse(bytes);
  const input = angularFixture(t, {
    manifests: {
      content: { dependencies: { '@cacheplane/partial-markdown': lockedPartialMarkdown } },
      angular: { peerDependencies: { '@angular/core': '^21.0.0' } },
      langgraph: {
        dependencies: {
          '@threadplane/core': '0.0.1',
          '@langchain/langgraph-sdk': '^1.10.0',
        },
      },
    },
  });
  const derived = deriveAngular({ ...input, root });
  for (const name of angularSeeds)
    assert.equal(
      derived.manifest.dependencies[name],
      root.packages['node_modules/' + name].version
    );
  assert.equal(
    Object.keys(selectPresentationLock(root, angularSeeds)).length,
    609
  );
  assert.equal(canonicalVendorGraph(root, angularSeeds).length, 395);
  assert.deepEqual(
    derived.lock.packages['node_modules/@pretable/core'],
    root.packages['node_modules/@pretable/core']
  );
  assert.ok(
    Object.keys(derived.lock.packages).some((path) =>
      path.includes('/node_modules/', 'node_modules/'.length)
    )
  );
  assert.ok(
    !Object.keys(derived.lock.packages).some((path) =>
      /node_modules\/(?:react|react-dom|@types\/react|@types\/react-dom)$/.test(
        path
      )
    )
  );
  for (const name of ['p-queue', 'p-timeout'])
    assert.ok(
      new Set(
        derived.graph
          .filter((record) => record.name === name)
          .map((record) => record.version)
      ).size > 1,
      `Keep SDK's conflicting ${name} versions`
    );
  assert.deepEqual(
    readFileSync(new URL('../../package-lock.json', import.meta.url)),
    bytes
  );
});

for (const name of angularSeeds) {
  test(`selected Angular requires explicit root seed ${name}`, (t) => {
    const input = angularFixture(t);
    assert.throws(
      () =>
        derivePresentationConsumer(
          input.root,
          input.tarballs,
          angularSeeds.filter((seed) => seed !== name),
          'angular-langgraph'
        ),
      /Exactly 20 selected Angular seeds required/
    );
  });
}

test('selected Angular rejects duplicate and arbitrary seeds', (t) => {
  const input = angularFixture(t);
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        [...angularSeeds, '@angular/build'],
        'angular-langgraph'
      ),
    /Exactly 20 selected Angular seeds required/
  );
  input.root.packages['node_modules/unrelated-server-package'] = pkg();
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        [...angularSeeds, 'unrelated-server-package'],
        'angular-langgraph'
      ),
    /Unexpected selected Angular seed/
  );
});

for (const name of [
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  '@ag-ui/client',
  '@mastra/client-js',
  '@langchain/langgraph',
  'langchain',
  'openai',
  '@anthropic-ai/sdk',
  '@threadplane/react',
]) {
  test(`selected Angular rejects transitive and installed unrelated package ${name}`, (t) => {
    const input = angularFixture(t);
    const derived = deriveAngular(input);
    const path = 'node_modules/' + name;
    input.root.packages[path] = pkg();
    input.root.packages['node_modules/@angular/build'].dependencies[name] =
      '^1.0.0';
    assert.throws(
      () => deriveAngular(input),
      /Unexpected (?:React|backend SDK|local package)/
    );
    mkdirSync(join(input.consumer, path), { recursive: true });
    writeJson(join(input.consumer, path, 'package.json'), {
      name,
      version: '1.0.0',
    });
    assert.throws(
      () =>
        assertPresentationInstallation(input.consumer, derived, input.tarballs),
      /Unexpected (?:React|backend SDK|local package)/
    );
  });
}

test('selected Angular requires exact local tarballs and compatible required local dependencies and peers', (t) => {
  const input = angularFixture(t);
  for (const name of Object.keys(input.tarballs)) {
    const missing = { ...input.tarballs };
    delete missing[name];
    assert.throws(
      () => deriveAngular({ ...input, tarballs: missing }),
      /tarballs required/
    );
  }
  assert.throws(
    () =>
      deriveAngular({
        ...input,
        tarballs: {
          ...input.tarballs,
          '@threadplane/react': input.tarballs['@threadplane/angular'],
        },
      }),
    /tarballs required/
  );
  assert.throws(
    () => deriveAngular({ ...input, tarballs: reactFixture(t).tarballs }),
    /tarballs required/
  );
  for (const manifests of [
    { angular: { peerDependencies: { '@angular/core': '^2.0.0' } } },
    { langgraph: { dependencies: { '@threadplane/core': '^2.0.0' } } },
    { langgraph: { dependencies: { '@threadplane/missing': '*' } } },
  ])
    assert.throws(
      () => deriveAngular(angularFixture(t, { manifests })),
      /must satisfy|does not satisfy|No local artifact policy/
    );
});

test('selected Angular rejects extra installed records and independent SDK graph drift', (t) => {
  const input = angularFixture(t);
  const derived = deriveAngular(input);
  const path = join(input.consumer, 'node_modules/unselected-vendor');
  mkdirSync(path);
  writeJson(join(path, 'package.json'), {
    name: 'unselected-vendor',
    version: '1.0.0',
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /Unexpected installed record/
  );
  rmSync(path, { recursive: true });
  writeJson(
    join(input.consumer, 'node_modules/@langchain/protocol/package.json'),
    { name: '@langchain/protocol', version: '1.1.0' }
  );
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /installed.*graph/i
  );
});

test('selected Angular rejects packed and installed artifact byte drift', (t) => {
  const input = angularFixture(t);
  const derived = deriveAngular(input);
  const tarball = input.tarballs['@threadplane/angular'].slice(5);
  const bytes = readFileSync(tarball);
  writeFileSync(tarball, 'tampered');
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /integrity/
  );
  writeFileSync(tarball, bytes);
  writeFileSync(
    join(input.consumer, 'node_modules/@threadplane/angular/index.js'),
    'tampered'
  );
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /bytes equal/
  );
});

test('unknown profiles are rejected during derivation and installed verification', (t) => {
  const input = angularFixture(t);
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        angularSeeds,
        'unknown'
      ),
    /Unknown presentation profile/
  );
  const derived = deriveAngular(input);
  assert.throws(
    () =>
      assertPresentationInstallation(
        input.consumer,
        { ...derived, profile: 'unknown' },
        input.tarballs
      ),
    /Unknown presentation profile/
  );
});

test('selected React profile derives only its local closure and preserves locked records, conflicts and root bytes', (t) => {
  const input = reactFixture(t);
  const before = JSON.stringify(input.root);
  const derived = deriveReact(input);
  assert.equal(derived.profile, 'react-langgraph');
  assert.deepEqual(
    Object.keys(derived.manifest.dependencies).sort(),
    [...reactSeeds, ...Object.keys(input.tarballs)].sort()
  );
  assert.equal(derived.manifest.overrides, undefined);
  for (const [path, record] of Object.entries(
    selectPresentationLock(input.root, reactSeeds)
  ))
    assert.deepEqual(derived.lock.packages[path], record);
  assert.equal(JSON.stringify(input.root), before);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  assert.equal(
    derived.lock.packages['node_modules/@threadplane/angular'],
    undefined
  );
  assert.ok(
    derived.graph.some(
      (record) => record.name === 'a' && record.version === '1.2.0'
    )
  );
});

test('selected React profile uses actual repository-locked Vite and SDK closure without Angular', (t) => {
  const root = JSON.parse(
    readFileSync(new URL('../../package-lock.json', import.meta.url))
  );
  const input = reactFixture(t, {
    manifests: {
      content: { dependencies: { '@cacheplane/partial-markdown': lockedPartialMarkdown } },
      langgraph: {
        dependencies: {
          '@threadplane/core': '0.0.1',
          '@langchain/langgraph-sdk': '^1.10.0',
        },
      },
    },
  });
  input.root = root;
  const derived = deriveReact(input);
  for (const name of reactSeeds)
    assert.equal(
      derived.manifest.dependencies[name],
      root.packages['node_modules/' + name].version
    );
  assert.ok(
    Object.keys(derived.lock.packages).some((path) =>
      path.includes('@esbuild/')
    )
  );
  assert.ok(
    Object.keys(derived.lock.packages).some((path) => path.includes('@rollup/'))
  );
  assert.ok(
    !Object.keys(derived.lock.packages).some((path) =>
      path.includes('@angular/')
    )
  );
  for (const name of ['p-queue', 'p-timeout']) {
    assert.ok(
      new Set(
        derived.graph
          .filter((record) => record.name === name)
          .map((record) => record.version)
      ).size > 1,
      `Keep SDK's conflicting ${name} versions`
    );
  }
});

test('selected React rejects an extra installed package outside every selected locked record', (t) => {
  const input = reactFixture(t);
  const derived = deriveReact(input);
  const path = join(input.consumer, 'node_modules/unselected-vendor');
  mkdirSync(path);
  writeJson(join(path, 'package.json'), {
    name: 'unselected-vendor',
    version: '1.0.0',
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /Unexpected installed record/
  );
});

for (const name of reactSeeds) {
  test(`selected React requires explicit root seed ${name}`, (t) => {
    const input = reactFixture(t);
    assert.throws(
      () =>
        derivePresentationConsumer(
          input.root,
          input.tarballs,
          reactSeeds.filter((seed) => seed !== name),
          'react-langgraph'
        ),
      /Exactly 12 selected React seeds required/
    );
  });
}

test('selected React rejects duplicate root seeds', (t) => {
  const input = reactFixture(t);
  assert.throws(
    () =>
      derivePresentationConsumer(
        input.root,
        input.tarballs,
        [...reactSeeds, 'vite'],
        'react-langgraph'
      ),
    /Exactly 12 selected React seeds required/
  );
});

for (const name of ['@mastra/core', 'unrelated-server-package']) {
  test(`selected React cannot admit arbitrary external root seed ${name}`, (t) => {
    const input = reactFixture(t);
    input.root.packages['node_modules/' + name] = pkg();
    assert.throws(
      () =>
        derivePresentationConsumer(
          input.root,
          input.tarballs,
          [...reactSeeds, name],
          'react-langgraph'
        ),
      /Unexpected selected React seed/
    );
  });
}

for (const name of [
  '@angular/core',
  '@angular/build',
  '@angular/compiler-cli',
  '@angular-devkit/core',
  '@schematics/angular',
  '@analogjs/vite-plugin-angular',
  'ng-packagr',
  '@ag-ui/client',
  '@mastra/client-js',
  '@langchain/langgraph',
  'langchain',
  'openai',
  '@anthropic-ai/sdk',
  '@threadplane/unknown',
]) {
  test(`selected React profile rejects unrelated selected and installed package ${name}`, (t) => {
    const input = reactFixture(t);
    const derived = deriveReact(input);
    const path = 'node_modules/' + name;
    input.root.packages[path] = pkg();
    assert.throws(
      () =>
        derivePresentationConsumer(
          input.root,
          input.tarballs,
          [...reactSeeds, name],
          'react-langgraph'
        ),
      /Unexpected (?:Angular|backend SDK|local package)/
    );
    mkdirSync(join(input.consumer, path), { recursive: true });
    writeJson(join(input.consumer, path, 'package.json'), {
      name,
      version: '1.0.0',
    });
    assert.throws(
      () =>
        assertPresentationInstallation(input.consumer, derived, input.tarballs),
      /Unexpected (?:Angular|backend SDK|local package)/
    );
  });
}

test('a selected consumer installs what React publishes as its own dependency', (t) => {
  const projects = ['content', 'core', 'react', 'langgraph'];
  const manifests = {
    langgraph: reactManifests.langgraph,
    react: {
      dependencies: {
        '@threadplane/content': '0.0.1',
        '@threadplane/answer-ui': '0.0.1',
      },
    },
    'answer-ui': { dependencies: { '@pretable/core': '1.0.0' } },
  };
  const input = reactFixture(t, {
    projects: [...projects, 'answer-ui'],
    manifests,
  });
  const derived = deriveReact(input);
  assert.ok(derived.manifest.dependencies['@threadplane/answer-ui']);
  assert.equal(
    derived.graph.find(record => record.name === '@threadplane/answer-ui').dependencies['@pretable/core'],
    '1.0.0'
  );
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  // Without its tarball npm would ask the registry for an unpublished version.
  assert.throws(
    () => deriveReact(reactFixture(t, { projects, manifests })),
    /candidate tarballs required/
  );
  // A tarball no selected package asks for is still refused.
  assert.throws(
    () => deriveReact(reactFixture(t, { projects: [...projects, 'answer-ui'] })),
    /candidate tarballs required/
  );
});

test('selected React requires exact local tarballs and compatible required local ranges', (t) => {
  const input = reactFixture(t);
  for (const name of Object.keys(input.tarballs)) {
    const missing = { ...input.tarballs };
    delete missing[name];
    assert.throws(
      () => deriveReact({ ...input, tarballs: missing }),
      /tarballs required/
    );
  }
  assert.throws(
    () =>
      deriveReact({
        ...input,
        tarballs: {
          ...input.tarballs,
          '@threadplane/angular': input.tarballs['@threadplane/react'],
        },
      }),
    /tarballs required/
  );
  for (const dependencies of [
    { '@threadplane/core': '^2.0.0' },
    { '@threadplane/missing': '*' },
  ]) {
    const bad = reactFixture(t, { manifests: { langgraph: { dependencies } } });
    assert.throws(
      () => deriveReact(bad),
      /does not satisfy|No local artifact policy/
    );
  }
});

test('default Markdown profile still requires Angular and denies backend SDKs', (t) => {
  const input = consumerFixture(t);
  const derived = derivePresentationConsumer(input.root, input.tarballs, ['a']);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  const path = join(input.consumer, 'node_modules/@langchain/langgraph-sdk');
  mkdirSync(path, { recursive: true });
  writeJson(join(path, 'package.json'), {
    name: '@langchain/langgraph-sdk',
    version: '1.0.0',
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /Unexpected backend SDK/
  );
  assert.throws(
    () =>
      derivePresentationConsumer(input.root, reactFixture(t).tarballs, ['a']),
    /six Markdown foundation tarballs/
  );
});

test('selected React retains independent installed bytes and range-satisfying graph drift checks', (t) => {
  const input = reactFixture(t);
  const derived = deriveReact(input);
  const file = join(
    input.consumer,
    'node_modules/@threadplane/langgraph/index.js'
  );
  writeFileSync(file, 'tampered');
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /bytes equal/
  );
  writeFileSync(file, 'export {};');
  writeJson(
    join(input.consumer, 'node_modules/b/node_modules/a/package.json'),
    { name: 'a', version: '1.3.0' }
  );
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /installed.*graph/i
  );
});

// A real child executable exercises the install boundary without downloading
// vendors. It reproduces only npm's filesystem result; real npm ci proof is separate.
function installerFixture(t, mutateLock = false, createInput = reactFixture) {
  const input = createInput(t);
  const prepared = join(input.consumer, 'prepared');
  cpSync(join(input.consumer, 'node_modules'), prepared, { recursive: true });
  rmSync(join(input.consumer, 'node_modules'), { recursive: true });
  const bin = join(input.consumer, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'npm'),
    `#!${process.execPath}\n` +
      `
import fs from 'node:fs';
import assert from 'node:assert/strict';
assert.deepEqual(process.argv.slice(2), ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
assert.equal(process.env.NATIVE_LANGGRAPH_API_KEY, undefined);
assert.equal(process.env.EXAMPLE_INSTALL_MARKER, 'selected-example');
assert.equal(process.env.npm_config_legacy_peer_deps, 'false');
fs.cpSync('prepared', 'node_modules', { recursive: true });
${mutateLock ? "fs.appendFileSync('package-lock.json', '\\n');" : ''}
`
  );
  chmodSync(join(bin, 'npm'), 0o755);
  return {
    ...input,
    env: {
      PATH: bin + ':' + process.env.PATH,
      EXAMPLE_INSTALL_MARKER: 'selected-example',
    },
  };
}

test('installer forwards selected seeds/profile and explicit sanitized environment through a child process', (t) => {
  const input = installerFixture(t);
  const proof = presentation.installPresentationConsumer(
    input.consumer,
    input.root,
    input.tarballs,
    {
      seeds: reactSeeds,
      profile: 'react-langgraph',
      env: input.env,
    }
  );
  assert.deepEqual(proof.seeds, reactSeeds);
  assert.equal(proof.profile, 'react-langgraph');
  for (const file of ['package.json', 'package-lock.json']) {
    const bytes = readFileSync(join(input.consumer, file), 'utf8');
    assert.doesNotMatch(
      bytes,
      /EXAMPLE_INSTALL_MARKER|selected-example|NATIVE_LANGGRAPH_API_KEY/
    );
  }
  assert.doesNotMatch(
    JSON.stringify(proof),
    /EXAMPLE_INSTALL_MARKER|selected-example|NATIVE_LANGGRAPH_API_KEY/
  );
});

test('selected installer rejects child-process lock mutation', (t) => {
  const input = installerFixture(t, true);
  assert.throws(
    () =>
      presentation.installPresentationConsumer(
        input.consumer,
        input.root,
        input.tarballs,
        {
          seeds: reactSeeds,
          profile: 'react-langgraph',
          env: input.env,
        }
      ),
    /preserves derived lock bytes/
  );
});

test('installer forwards the Angular profile and seeds through the existing child-process boundary', (t) => {
  const input = installerFixture(t, false, angularFixture);
  const proof = presentation.installPresentationConsumer(
    input.consumer,
    input.root,
    input.tarballs,
    { seeds: angularSeeds, profile: 'angular-langgraph', env: input.env }
  );
  assert.deepEqual(proof.seeds, angularSeeds);
  assert.equal(proof.profile, 'angular-langgraph');
});

test('selected Angular installer rejects child-process lock mutation', (t) => {
  const input = installerFixture(t, true, angularFixture);
  assert.throws(
    () =>
      presentation.installPresentationConsumer(
        input.consumer,
        input.root,
        input.tarballs,
        { seeds: angularSeeds, profile: 'angular-langgraph', env: input.env }
      ),
    /preserves derived lock bytes/
  );
});

test('installer preserves the AG-UI profile, exact lock and supported RxJS policy through the child boundary', (t) => {
  const input = installerFixture(t, false, agUiReactFixture);
  const proof = presentation.installPresentationConsumer(
    input.consumer,
    input.root,
    input.tarballs,
    { seeds: agUiReactSeeds, profile: 'react-ag-ui', env: input.env }
  );
  assert.deepEqual(proof.seeds, agUiReactSeeds);
  assert.equal(proof.profile, 'react-ag-ui');
  assert.deepEqual(
    JSON.parse(readFileSync(join(input.consumer, 'package.json'))).overrides,
    { rxjs: '~7.8.0' }
  );
});

test('selected AG-UI installer rejects child-process lock mutation', (t) => {
  const input = installerFixture(t, true, agUiReactFixture);
  assert.throws(
    () =>
      presentation.installPresentationConsumer(
        input.consumer,
        input.root,
        input.tarballs,
        { seeds: agUiReactSeeds, profile: 'react-ag-ui', env: input.env }
      ),
    /preserves derived lock bytes/
  );
});

test('derives local records from packed manifests and byte integrity with exact seeds and no overrides', (t) => {
  const { root, tarballs } = consumerFixture(t);
  const derived = derivePresentationConsumer(root, tarballs, ['a']);
  assert.ok(
    derived.manifest && derived.lock,
    'Derived consumer manifest and lock required'
  );
  assert.equal(derived.manifest.dependencies.a, '1.0.0');
  assert.equal(derived.manifest.overrides, undefined);
  assert.deepEqual(derived.lock.packages[''], derived.manifest);
  assert.deepEqual(
    derived.lock.packages['node_modules/a'],
    root.packages['node_modules/a']
  );
  const record = derived.lock.packages['node_modules/@threadplane/content'];
  assert.deepEqual(record.dependencies, { a: '^1.0.0' });
  assert.equal(record.resolved, tarballs['@threadplane/content']);
  assert.equal(
    record.integrity,
    'sha512-' +
      createHash('sha512')
        .update(readFileSync(record.resolved.slice(5)))
        .digest('base64')
  );
});

test('independently rejects actual installed rangesatisfying drift with unchanged lock', (t) => {
  const input = consumerFixture(t);
  const derived = derivePresentationConsumer(input.root, input.tarballs, ['a']);
  assertPresentationInstallation(input.consumer, derived, input.tarballs);
  writeJson(join(input.consumer, 'node_modules/b/package.json'), {
    name: 'b',
    version: '1.1.0',
    dependencies: { a: '^1.0.0' },
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /installed.*graph/i
  );
});

test('independently rejects installed seed drift even when a matching record exists nested', (t) => {
  const input = consumerFixture(t);
  const derived = derivePresentationConsumer(input.root, input.tarballs, ['a']);
  writeJson(join(input.consumer, 'node_modules/a/package.json'), {
    name: 'a',
    version: '1.1.0',
    dependencies: { b: '^1.0.0' },
  });
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /root selection/i
  );
});

test('rejects tarball resolution, integrity, archive byte and installed byte tampering', (t) => {
  const input = consumerFixture(t);
  const derived = derivePresentationConsumer(input.root, input.tarballs, ['a']);
  const path = 'node_modules/@threadplane/content';
  assert.ok(derived.lock, 'Derived consumer lock required');
  const wrongPath = structuredClone(derived);
  wrongPath.lock.packages[path].resolved = input.tarballs['@threadplane/react'];
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, wrongPath, input.tarballs),
    /selected tarball/
  );
  const wrongIntegrity = structuredClone(derived);
  wrongIntegrity.lock.packages[path].integrity = 'sha512-tampered';
  assert.throws(
    () =>
      assertPresentationInstallation(
        input.consumer,
        wrongIntegrity,
        input.tarballs
      ),
    /integrity/
  );
  const tarball = input.tarballs['@threadplane/content'].slice(5),
    bytes = readFileSync(tarball);
  writeFileSync(tarball, 'tampered');
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /integrity/
  );
  writeFileSync(tarball, bytes);
  writeFileSync(join(input.consumer, path, 'index.js'), 'tampered');
  assert.throws(
    () =>
      assertPresentationInstallation(input.consumer, derived, input.tarballs),
    /bytes equal/
  );
});
