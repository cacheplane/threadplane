import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  lstatSync,
  cpSync,
  realpathSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import * as consumerTools from './consumer.mjs';
import {
  inputFingerprint,
  copyApplication,
  buildConsumer,
  prepareConsumer,
} from './consumer.mjs';
import { prepareDevelopment } from './serve-worker.mjs';
import { frozenInputFingerprint } from './source-mirror.mjs';
import { selectedBuildInputRoots } from './build-workspace.mjs';

const repository = fileURLToPath(new URL('../../../../', import.meta.url));

test('production composition requires installed typing indicator runtime and declarations', async (t) => {
  const consumer = mkdtempSync(join(tmpdir(), 'native-typing-composition-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  const modules = [
    '@threadplane/langgraph/src/runtime/create-session',
    '@threadplane/react/src/use-agent',
    '@threadplane/react/src/markdown/markdown',
    ...[
      'message-list',
      'chat-message',
      'reasoning',
      'approval-card',
      'select',
      'message-actions',
      'message-rating',
      'citations',
      'citation-preview',
      'text-transcript',
      'suggestions',
      'error',
      'typing-indicator',
      'scroll-bubble',
    ].map((name) => '@threadplane/react/src/chat/' + name),
    '@threadplane/react/src/render/render-spec',
    '@threadplane/content/src/markdown/create-markdown',
    '@threadplane/content/src/messages/create-message-content',
    '@threadplane/content/src/a2ui/create-surfaces',
    '@threadplane/a2ui/src/v1/index',
  ];
  const sources = [
    'application',
    'a2ui-message-content',
    'a2ui-trip-catalog',
  ].map((name) => 'react/src/' + name + '.ts');
  const types = [
    ...sources,
    'node_modules/@threadplane/a2ui/index.d.ts',
    ...modules.map((name) => 'node_modules/' + name + '.d.ts'),
  ];
  const runtime = [
    ...sources,
    ...modules.map((name) => 'node_modules/' + name + '.js'),
    ...['inline-preview', 'preview-position', 'inline-citation'].map(
      (name) => 'node_modules/@threadplane/react/src/markdown/' + name + '.js'
    ),
  ];
  for (const path of [...types, ...runtime, 'node_modules/vite/bin/vite.js']) {
    mkdirSync(join(consumer, path, '..'), { recursive: true });
    writeFileSync(join(consumer, path), '');
  }
  const output = join(consumer, 'react/dist');
  mkdirSync(output, { recursive: true });
  const operations = await consumerTools.productionOperations(repository);
  const bundle = (typePaths, runtimePaths) => {
    writeFileSync(
      join(output, 'build-inputs.json'),
      JSON.stringify(runtimePaths)
    );
    return operations.bundle({
      consumer,
      configuration: 'production',
      framework: 'react',
      profile: 'react-native-a2ui-langgraph',
      compilation: {
        inputs: Object.fromEntries(typePaths.map((path) => [path, 'hash'])),
      },
    });
  };
  assert.doesNotThrow(() => bundle(types, runtime));
  const prefix = 'node_modules/@threadplane/react/src/chat/typing-indicator';
  assert.throws(
    () =>
      bundle(
        types.filter((path) => path !== prefix + '.d.ts'),
        runtime
      ),
    /Installed declarations required:.*typing-indicator/
  );
  assert.throws(
    () =>
      bundle(
        types,
        runtime.filter((path) => path !== prefix + '.js')
      ),
    /Installed runtime required:.*typing-indicator/
  );
  const scroll = 'node_modules/@threadplane/react/src/chat/scroll-bubble';
  const message = 'node_modules/@threadplane/react/src/chat/chat-message';
  assert.throws(
    () =>
      bundle(
        types.filter((path) => path !== message + '.d.ts'),
        runtime
      ),
    /Installed declarations required:.*chat-message/
  );
  assert.throws(
    () =>
      bundle(
        types,
        runtime.filter((path) => path !== message + '.js')
      ),
    /Installed runtime required:.*chat-message/
  );
  assert.throws(
    () =>
      bundle(
        types.filter((path) => path !== scroll + '.d.ts'),
        runtime
      ),
    /Installed declarations required:.*scroll-bubble/
  );
  assert.throws(
    () =>
      bundle(
        types,
        runtime.filter((path) => path !== scroll + '.js')
      ),
    /Installed runtime required:.*scroll-bubble/
  );
});

test('explicit native feature selection validates framework and profile before preparation effects', async (t) => {
  assert.equal(
    consumerTools.selectedConsumerProfile('react'),
    'react-native-a2ui-langgraph'
  );
  assert.equal(
    consumerTools.selectedConsumerProfile('angular'),
    'angular-langgraph'
  );
  assert.equal(
    consumerTools.selectedConsumerProfile(
      'react',
      'react-native-a2ui-langgraph'
    ),
    'react-native-a2ui-langgraph'
  );
  for (const [framework, profile] of [
    ['angular', 'react-native-a2ui-langgraph'],
    ['react', 'angular-langgraph'],
    ['angular', 'react-langgraph'],
    ['react', 'unknown'],
    ['vue', 'react-native-a2ui-langgraph'],
  ]) {
    const temporary = mkdtempSync(join(tmpdir(), 'native-invalid-profile-'));
    t.after(() => rmSync(temporary, { recursive: true, force: true }));
    await assert.rejects(
      prepareConsumer({
        root: '/nonexistent-native-root',
        temporary,
        framework,
        profile,
      }),
      /framework|profile/i
    );
    assert.deepEqual(readdirSync(temporary), []);
  }
});

test('selected installed test graph preserves shared tests and admits only pure React specs for feature selection', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'native-test-graph-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const path of [
    'shared/ordinary.spec.js',
    'shared/contract.type-test.js',
    'react/src/feature.spec.js',
    'react/src/contract.type-test.js',
    'react/src/component.spec.jsx',
  ]) {
    mkdirSync(join(directory, 'test-output', path, '..'), { recursive: true });
    writeFileSync(join(directory, 'test-output', path), '');
  }
  const feature = consumerTools.installedTestGraph(
    'react',
    'react-native-a2ui-langgraph'
  );
  assert.equal(feature.config, 'tsconfig.test.react.json');
  assert.deepEqual(
    consumerTools
      .collectInstalledTestSpecs(directory, feature)
      .map((path) => path.slice(directory.length + 1)),
    [
      'test-output/shared/ordinary.spec.js',
      'test-output/react/src/feature.spec.js',
    ]
  );
  for (const framework of ['react', 'angular']) {
    const ordinary = consumerTools.installedTestGraph(
      framework,
      framework + '-langgraph'
    );
    assert.equal(ordinary.config, 'tsconfig.test.json');
    assert.equal(
      consumerTools.collectInstalledTestSpecs(directory, ordinary).length,
      1
    );
  }
  const common = JSON.parse(
    readFileSync(join(repository, 'examples/chat/native/tsconfig.test.json'))
  );
  const selected = JSON.parse(
    readFileSync(join(repository, 'examples/chat/native', feature.config))
  );
  assert.equal(selected.extends, './tsconfig.test.json');
  assert.deepEqual(selected.include, [
    ...common.include,
    'react/src/**/*.spec.ts',
  ]);
});

test('preparation propagates the explicit feature profile to each selected stage', async (t) => {
  const root = fixture(t),
    temporary = join(root, 'selected');
  mkdirSync(temporary);
  const profiles = [];
  const prepared = await prepareConsumer({
    root,
    temporary,
    profile: 'react-native-a2ui-langgraph',
    operations: {
      build(context) {
        profiles.push(context.profile);
      },
      pack(context) {
        profiles.push(context.profile);
        return { tarballs: {} };
      },
      install(context) {
        profiles.push(context.profile);
      },
    },
  });
  assert.equal(prepared.context.profile, 'react-native-a2ui-langgraph');
  assert.deepEqual(profiles, Array(3).fill('react-native-a2ui-langgraph'));
});

test('native production default propagates one explicit profile through every stage and retained provenance', async (t) => {
  const root = fixture(t),
    profiles = [];
  const stages = {
    build(context) {
      profiles.push(context.profile);
    },
    pack(context) {
      profiles.push(context.profile);
      return { tarballs: {}, hashes: {}, emission: {} };
    },
    install(context) {
      profiles.push(context.profile);
      return {};
    },
    compile(context) {
      profiles.push(context.profile);
      return { inputs: {} };
    },
    bundle(context) {
      profiles.push(context.profile);
      const output = join(context.consumer, 'react/dist');
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'index.html'), 'native');
      return { output, inputs: {} };
    },
  };
  const built = await buildConsumer({ root, operations: stages });
  assert.deepEqual(profiles, Array(5).fill('react-native-a2ui-langgraph'));
  assert.equal(built.provenance.profile, 'react-native-a2ui-langgraph');
});

test('selected test fingerprint freezes the feature config without changing ordinary graph inputs', (t) => {
  const root = fixture(t);
  const path = join(root, 'examples/chat/native/tsconfig.test.react.json');
  writeFileSync(path, '{"extends":"./tsconfig.test.json"}');
  const feature = consumerTools.testInputFingerprint(
    root,
    'react',
    'react-native-a2ui-langgraph'
  );
  const ordinary = consumerTools.testInputFingerprint(
    root,
    'react',
    'react-langgraph'
  );
  const angular = consumerTools.testInputFingerprint(root, 'angular');
  assert.ok(feature['examples/chat/native/tsconfig.test.react.json']);
  assert.equal(
    ordinary['examples/chat/native/tsconfig.test.react.json'],
    undefined
  );
  writeFileSync(path, '{"changed":true}');
  assert.notDeepEqual(
    consumerTools.testInputFingerprint(
      root,
      'react',
      'react-native-a2ui-langgraph'
    ),
    feature
  );
  assert.deepEqual(
    consumerTools.testInputFingerprint(root, 'react', 'react-langgraph'),
    ordinary
  );
  assert.deepEqual(
    consumerTools.testInputFingerprint(root, 'angular'),
    angular
  );
});
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'native-contract-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const path of [
    'libs/core/src/index.ts',
    'libs/a2ui/src/index.ts',
    'libs/content/src/index.ts',
    'libs/react/src/index.ts',
    'libs/angular/src/index.ts',
    'libs/langgraph/src/runtime/create-session.ts',
    'libs/langgraph/src/runtime/fetch.ts',
    'libs/design-tokens/src/lib/tokens.css',
    'libs/telemetry/project.json',
    'fixtures/react-parity/traces/langgraph-text-state.sse',
    'scripts/react-parity/build.mjs',
    'scripts/entry-point.mjs',
    'package.json',
    'package-lock.json',
    'nx.json',
    'tsconfig.base.json',
  ]) {
    mkdirSync(join(directory, path, '..'), { recursive: true });
    writeFileSync(
      join(directory, path),
      path.endsWith('.json') ? '{}' : 'original'
    );
  }
  mkdirSync(join(directory, 'node_modules'));
  const app = join(repository, 'examples/chat/native');
  if (existsSync(join(app, 'react/index.html')))
    cpSync(app, join(directory, 'examples/chat/native'), { recursive: true });
  return directory;
}

test('Angular copy admits only selected authored shell with strict independent configuration', (t) => {
  const root = fixture(t),
    consumer = join(root, 'consumer');
  const copied = copyApplication(root, consumer, {
    framework: 'angular',
    assistantId: 'configured',
  });
  assert.ok(
    copied['angular/src/app.component.ts'],
    'Authored Angular shell required'
  );
  assert.equal(existsSync(join(consumer, 'react')), false);
  const config = JSON.parse(
    readFileSync(join(consumer, 'angular/tsconfig.json'))
  );
  assert.equal(config.extends, undefined);
  assert.equal(config.compilerOptions.paths, undefined);
  assert.equal(config.compilerOptions.strict, true);
  assert.equal(config.compilerOptions.skipLibCheck, false);
  assert.equal(config.angularCompilerOptions.strictTemplates, true);
  assert.equal(
    JSON.parse(readFileSync(join(consumer, 'shared/browser-config.json')))
      .assistantId,
    'configured'
  );
  assert.throws(
    () => copyApplication(root, join(root, 'bad'), { framework: 'vue' }),
    /framework/i
  );
});

for (const outcome of [
  'success',
  'compile-failure',
  'source-drift',
  'owned-drift',
])
  test(`Angular selected preparation preserves atomic ownership: ${outcome}`, async (t) => {
    const root = fixture(t),
      temporaryParent = join(root, 'temporaries');
    const output = join(root, 'dist/examples/chat/native/angular');
    mkdirSync(temporaryParent);
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, 'index.html'), 'previous');
    const stages = {
      build(context) {
        assert.equal(context.framework, 'angular');
        assert.ok(
          existsSync(join(context.buildRoot, 'libs/angular/src/index.ts'))
        );
        assert.equal(existsSync(join(context.buildRoot, 'libs/react')), false);
        assert.equal(existsSync(join(context.consumer, 'react')), false);
        if (outcome === 'owned-drift')
          writeFileSync(
            join(context.buildRoot, 'libs/angular/src/index.ts'),
            'drift'
          );
      },
      pack() {
        return { tarballs: {}, hashes: {}, emission: {} };
      },
      install() {
        return {};
      },
      compile() {
        if (outcome === 'compile-failure') throw new Error('template failed');
        if (outcome === 'source-drift')
          writeFileSync(
            join(root, 'examples/chat/native/angular/src/app.component.ts'),
            'drift'
          );
        return { inputs: {} };
      },
      bundle({ consumer }) {
        const output = join(consumer, 'angular/dist/browser');
        mkdirSync(output, { recursive: true });
        writeFileSync(join(output, 'index.html'), 'new');
        return { output, inputs: {} };
      },
    };
    const result = buildConsumer({
      root,
      framework: 'angular',
      temporaryParent,
      operations: stages,
    });
    if (outcome === 'success') {
      const built = await result;
      assert.equal(built.output, output);
      assert.equal(built.provenance.framework, 'angular');
      assert.ok(built.provenance.inputs['libs/angular/src/index.ts']);
      assert.equal(
        Object.keys(built.provenance.inputs).some(
          (path) =>
            path.startsWith('libs/react/') ||
            path.startsWith('examples/chat/native/react/')
        ),
        false
      );
    } else await assert.rejects(result, /template failed|inputs changed/i);
    assert.equal(
      readFileSync(join(output, 'index.html'), 'utf8'),
      outcome === 'success' ? 'new' : 'previous'
    );
    assert.deepEqual(readdirSync(temporaryParent), []);
  });

test('preparation builds and packs byte-identical selected sources in its own workspace', async (t) => {
  const root = fixture(t);
  const temporary = join(root, 'owned');
  mkdirSync(temporary);
  for (const path of [
    'libs/core/.env.local',
    'libs/core/dist/stale.js',
    'libs/core/.install-collector/stale.mjs',
    'libs/a2ui/.env.local',
    'libs/a2ui/dist/stale.js',
    'libs/a2ui/src/v1/engine.generated.js',
  ]) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), 'excluded');
  }
  const roots = [];
  const check = ({ buildRoot }) => {
    assert.equal(buildRoot, join(temporary, 'build-workspace'));
    assert.notEqual(buildRoot, root);
    assert.deepEqual(
      inputFingerprint(buildRoot, selectedBuildInputRoots(buildRoot)),
      inputFingerprint(root, selectedBuildInputRoots(root))
    );
    for (const path of [
      'libs/core/.env.local',
      'libs/core/dist',
      'libs/core/.install-collector',
      'libs/a2ui/.env.local',
      'libs/a2ui/dist',
      'libs/a2ui/src/v1/engine.generated.js',
      'examples/chat/native',
      'libs/design-tokens',
      'libs/telemetry/src',
    ])
      assert.equal(existsSync(join(buildRoot, path)), false, path);
    assert.equal(
      readFileSync(join(buildRoot, 'libs/core/src/index.ts'), 'utf8'),
      'original'
    );
    assert.equal(
      readFileSync(join(buildRoot, 'libs/a2ui/src/index.ts'), 'utf8'),
      'original'
    );
    assert.equal(
      readFileSync(join(buildRoot, 'libs/telemetry/project.json'), 'utf8'),
      '{}'
    );
    assert.equal(
      realpathSync(join(buildRoot, 'node_modules')),
      realpathSync(join(root, 'node_modules'))
    );
    roots.push(buildRoot);
  };
  await prepareConsumer({
    root,
    temporary,
    operations: {
      build: check,
      pack(context) {
        check(context);
        return { tarballs: {} };
      },
      install({ consumer, buildRoot }) {
        assert.notEqual(consumer, buildRoot);
        assert.equal(existsSync(join(consumer, 'node_modules')), false);
      },
    },
  });
  assert.equal(roots.length, 2);
});

test('development preparation allows mutable app and token changes during the private build', async (t) => {
  const root = fixture(t);
  const temporary = join(root, 'owned');
  mkdirSync(temporary);
  writeFileSync(
    join(temporary, 'frozen.json'),
    JSON.stringify(frozenInputFingerprint(root))
  );
  const result = await prepareDevelopment({
    root,
    temporary,
    operations: {
      build() {
        writeFileSync(
          join(root, 'examples/chat/native/react/src/app.tsx'),
          'authored startup edit'
        );
        writeFileSync(
          join(root, 'libs/design-tokens/src/lib/tokens.css'),
          'mutable token edit'
        );
      },
      pack() {
        return { tarballs: {} };
      },
      install() {
        return { installed: true };
      },
    },
  });
  assert.equal(result.installation.installed, true);
  assert.deepEqual(
    result.buildInputs,
    inputFingerprint(root, selectedBuildInputRoots(root))
  );
});

for (const phase of ['build', 'pack', 'new-config'])
  test(`rejects owned source drift after ${phase} and cleans only owned preparation`, async (t) => {
    const root = fixture(t);
    const temporaryParent = join(root, 'temporaries');
    mkdirSync(temporaryParent);
    const stages = {
      build() {},
      pack() {
        return { tarballs: {} };
      },
      install() {
        assert.fail('Drift must stop before installation');
      },
    };
    stages[phase === 'new-config' ? 'build' : phase] = ({ buildRoot }) => {
      assert.ok(buildRoot, 'A private build root is required');
      writeFileSync(
        join(
          buildRoot,
          phase === 'new-config'
            ? 'tsconfig.extra.json'
            : 'libs/core/src/index.ts'
        ),
        'owned drift'
      );
      return { tarballs: {} };
    };
    await assert.rejects(
      buildConsumer({ root, temporaryParent, operations: stages }),
      /Owned build inputs changed/
    );
    assert.deepEqual(readdirSync(temporaryParent), []);
    assert.equal(
      readFileSync(join(root, 'libs/core/src/index.ts'), 'utf8'),
      'original'
    );
  });

test('fingerprint includes runtime, transport, tooling, lock, tokens and app source edits', (t) => {
  const root = fixture(t);
  const before = inputFingerprint(root);
  for (const path of [
    'libs/core/src/index.ts',
    'libs/langgraph/src/runtime/fetch.ts',
    'scripts/react-parity/build.mjs',
    'package-lock.json',
    'libs/design-tokens/src/lib/tokens.css',
  ]) {
    writeFileSync(join(root, path), 'edited');
    assert.notDeepEqual(inputFingerprint(root), before, path);
    writeFileSync(join(root, path), path.endsWith('.json') ? '{}' : 'original');
  }
});

test('copies authored sources and plain tokens with standalone strict config', (t) => {
  const root = fixture(t),
    consumer = join(root, 'consumer');
  mkdirSync(consumer);
  const copied = copyApplication(root, consumer, { assistantId: '' });
  assert.ok(
    existsSync(join(consumer, 'react/src/app.tsx')),
    'Real app was copied'
  );
  assert.equal(
    lstatSync(join(consumer, 'react/src/app.tsx')).isSymbolicLink(),
    false
  );
  assert.equal(
    readFileSync(join(consumer, 'react/src/app.tsx'), 'utf8'),
    readFileSync(join(root, 'examples/chat/native/react/src/app.tsx'), 'utf8')
  );
  const config = JSON.parse(
    readFileSync(join(consumer, 'react/tsconfig.json'), 'utf8')
  );
  assert.equal(config.extends, undefined);
  assert.equal(config.compilerOptions.paths, undefined);
  assert.equal(config.compilerOptions.strict, true);
  assert.equal(config.compilerOptions.skipLibCheck, false);
  const applicationConfig = JSON.parse(
    readFileSync(join(consumer, 'react/tsconfig.app.json'))
  );
  assert.ok(
    applicationConfig.exclude.includes('src/application-fixture.ts'),
    'Production compiler excludes test-only application fixture'
  );
  assert.equal(
    readFileSync(join(consumer, 'shared/tokens.css'), 'utf8'),
    'original'
  );
  assert.deepEqual(
    JSON.parse(
      readFileSync(join(consumer, 'shared/browser-config.json'), 'utf8')
    ),
    { assistantId: '', apiBase: '/api' }
  );
  assert.ok(Object.keys(copied).includes('react/src/app.tsx'));
});

test('never copies dotenv files from authored source or shared directories', (t) => {
  const root = fixture(t),
    consumer = join(root, 'consumer');
  const source = join(root, 'examples/chat/native');
  mkdirSync(join(source, 'shared'), { recursive: true });
  for (const file of [
    'react/src/.env',
    'shared/.env.local',
    'shared/.local.env',
  ])
    writeFileSync(
      join(source, file),
      'NATIVE_LANGGRAPH_API_KEY=owned-copy-secret'
    );
  copyApplication(root, consumer);
  for (const file of [
    'react/src/.env',
    'shared/.env.local',
    'shared/.local.env',
  ])
    assert.equal(existsSync(join(consumer, file)), false);
});

test('initial copy uses the live mirror allowlist for public assets and excludes private or generated artifacts', (t) => {
  const root = fixture(t),
    consumer = join(root, 'consumer');
  const source = join(root, 'examples/chat/native');
  for (const path of [
    'react/public/icon.svg',
    'react/src/private.pem',
    'shared/private.key',
    'react/public/.env',
    'react/src/node_modules/dependency.ts',
    'shared/dist/output.js',
  ]) {
    mkdirSync(join(source, path, '..'), { recursive: true });
    writeFileSync(
      join(source, path),
      path.endsWith('.svg') ? '<svg/>' : 'private'
    );
  }
  copyApplication(root, consumer);
  assert.equal(
    readFileSync(join(consumer, 'react/public/icon.svg'), 'utf8'),
    '<svg/>'
  );
  for (const path of [
    'react/src/private.pem',
    'shared/private.key',
    'react/public/.env',
    'react/src/node_modules/dependency.ts',
    'shared/dist/output.js',
  ])
    assert.equal(existsSync(join(consumer, path)), false, path);
});

test('initial copy rejects a symlink in an authored source ancestor', (t) => {
  const root = fixture(t),
    consumer = join(root, 'consumer');
  const react = join(root, 'examples/chat/native/react'),
    outside = join(root, 'outside-react');
  cpSync(react, outside, { recursive: true });
  rmSync(react, { recursive: true });
  symlinkSync(outside, react, 'dir');
  assert.throws(() => copyApplication(root, consumer), /source links/i);
});

function operations(root, events, failAt, editAt) {
  const step = (name) => {
    events.push(name);
    if (name === editAt)
      writeFileSync(
        join(root, 'libs/core/src/index.ts'),
        'changed during preparation'
      );
    if (name === failAt) throw new Error(name + ' failed');
  };
  return {
    build() {
      assert.equal(
        readFileSync(join(root, 'libs/core/src/index.ts'), 'utf8'),
        'current before preparation'
      );
      step('build');
    },
    pack() {
      step('pack');
      return { tarballs: {}, emission: {} };
    },
    install() {
      step('install');
      return { artifacts: {}, graph: [] };
    },
    compile() {
      step('compile');
      return { inputs: [] };
    },
    bundle({ consumer }) {
      step('bundle');
      const output = join(consumer, 'react/dist');
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'index.html'), 'new valid app');
      return { output, inputs: [] };
    },
  };
}

for (const outcome of ['success', 'failure', 'drift', 'publication failure'])
  test(`capture is awaited before publication and cleanup (${outcome})`, async (t) => {
    const root = fixture(t),
      output = join(root, 'published'),
      temporaryParent = join(root, 'temporary');
    mkdirSync(output);
    mkdirSync(temporaryParent);
    writeFileSync(join(output, 'index.html'), 'previous');
    writeFileSync(
      join(root, 'libs/core/src/index.ts'),
      'current before preparation'
    );
    let captured = false,
      discarded = false,
      temporary;
    const result = buildConsumer({
      root,
      output,
      temporaryParent,
      operations: operations(root, []),
      async capture(context) {
        temporary = context.temporary;
        assert.ok(existsSync(context.buildRoot));
        assert.ok(existsSync(context.bundle.output));
        assert.deepEqual(context.provenance.compiler, context.compilation);
        assert.deepEqual(context.provenance.installation, context.installation);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(
          readFileSync(join(output, 'index.html'), 'utf8'),
          'previous'
        );
        assert.ok(existsSync(temporary));
        captured = true;
        if (outcome === 'failure') throw new Error('capture failed');
        if (outcome === 'drift')
          writeFileSync(join(root, 'package.json'), '{"drift":true}');
        if (outcome === 'publication failure')
          rmSync(context.bundle.output, { recursive: true });
        return {
          discard() {
            discarded = true;
          },
        };
      },
    });
    if (outcome === 'success') await result;
    else
      await assert.rejects(
        result,
        outcome === 'failure'
          ? /capture failed/
          : outcome === 'drift'
          ? /inputs changed/i
          : /ENOENT/
      );
    assert.equal(captured, true, 'Capture must run');
    assert.equal(discarded, ['drift', 'publication failure'].includes(outcome));
    assert.equal(existsSync(temporary), false);
    assert.deepEqual(readdirSync(temporaryParent), []);
    assert.equal(
      readFileSync(join(output, 'index.html'), 'utf8'),
      outcome === 'success' ? 'new valid app' : 'previous'
    );
  });

for (const phase of ['build', 'install', 'compile', 'bundle'])
  test(`${phase} failure cleans owned temporary work and preserves previous valid artifact`, async (t) => {
    const root = fixture(t),
      output = join(root, 'dist/app'),
      temporaryParent = join(root, 'temp');
    mkdirSync(output, { recursive: true });
    mkdirSync(temporaryParent);
    writeFileSync(join(output, 'index.html'), 'previous valid app');
    writeFileSync(
      join(root, 'libs/core/src/index.ts'),
      'current before preparation'
    );
    await assert.rejects(
      buildConsumer({
        root,
        output,
        temporaryParent,
        configuration: 'production',
        operations: operations(root, [], phase),
      }),
      new RegExp(phase + ' failed')
    );
    assert.equal(
      readFileSync(join(output, 'index.html'), 'utf8'),
      'previous valid app'
    );
    assert.deepEqual(readdirSync(temporaryParent), []);
    assert.deepEqual(readdirSync(join(root, 'dist')), ['app']);
  });

for (const phase of ['build', 'install'])
  test(`rejects source change during ${phase} before accepting artifacts`, async (t) => {
    const root = fixture(t),
      events = [];
    writeFileSync(
      join(root, 'libs/core/src/index.ts'),
      'current before preparation'
    );
    await assert.rejects(
      buildConsumer({
        root,
        output: join(root, 'output'),
        operations: operations(root, events, undefined, phase),
      }),
      /inputs changed/i
    );
    assert.equal(
      events.includes(phase === 'build' ? 'pack' : 'compile'),
      false
    );
  });

test('rebuilds current source after old outputs and publishes only fully built artifacts', async (t) => {
  const root = fixture(t),
    events = [],
    output = join(root, 'output');
  mkdirSync(join(root, 'dist/libs/core'), { recursive: true });
  writeFileSync(join(root, 'dist/libs/core/index.js'), 'old build');
  writeFileSync(
    join(root, 'libs/core/src/index.ts'),
    'current before preparation'
  );
  const result = await buildConsumer({
    root,
    output,
    operations: operations(root, events),
  });
  assert.deepEqual(events, ['build', 'pack', 'install', 'compile', 'bundle']);
  assert.equal(
    readFileSync(join(output, 'index.html'), 'utf8'),
    'new valid app'
  );
  assert.deepEqual(result.provenance.inputs, inputFingerprint(root));
  assert.ok(result.provenance.outputs['index.html']);
});

test('physical consumer path stays consistent when the system temporary directory is an alias', async (t) => {
  const root = fixture(t),
    physical = join(root, 'physical'),
    alias = join(root, 'alias');
  mkdirSync(physical);
  symlinkSync(physical, alias, 'dir');
  writeFileSync(
    join(root, 'libs/core/src/index.ts'),
    'current before preparation'
  );
  const stages = operations(root, []);
  const build = stages.build;
  stages.build = (context) => {
    assert.equal(context.consumer, realpathSync(context.consumer));
    build(context);
  };
  await buildConsumer({
    root,
    output: join(root, 'output'),
    temporaryParent: alias,
    operations: stages,
  });
});

for (const phase of ['before-worker', 'build', 'pack', 'install'])
  test(`development preparation honors parent's frozen baseline at ${phase}`, async (t) => {
    const root = fixture(t),
      events = [];
    const temporary = mkdtempSync(join(tmpdir(), 'native-preparation-test-'));
    t.after(() => rmSync(temporary, { recursive: true, force: true }));
    writeFileSync(
      join(root, 'libs/core/src/index.ts'),
      'current before preparation'
    );
    writeFileSync(
      join(temporary, 'frozen.json'),
      JSON.stringify(frozenInputFingerprint(root))
    );
    if (phase === 'before-worker')
      writeFileSync(join(root, 'package.json'), '{"edited":true}');
    await assert.rejects(
      prepareDevelopment({
        root,
        temporary,
        operations: operations(root, events, undefined, phase),
      }),
      /Frozen development inputs changed; restart/
    );
    assert.deepEqual(
      events,
      phase === 'before-worker'
        ? []
        : ['build', 'pack', 'install'].slice(
            0,
            ['build', 'pack', 'install'].indexOf(phase) + 1
          )
    );
  });
