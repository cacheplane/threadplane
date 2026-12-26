import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  cpSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { satisfies } from 'semver';
import {
  assertInstalledArtifacts,
  assertLocalResolutions,
  effectiveRange,
  localArtifactRecords,
  lockedVendorGraph,
  sha256,
  fileHashes,
} from './langgraph-package.mjs';
import { packedProjects, publishedDependencies } from './package-policy.mjs';
import { runConsumer } from './verify-packages.mjs';
import { assertInstalledInputs } from './ag-ui-package.mjs';
import { checkTypes } from './verify-langgraph-package.mjs';

export function presentationConfiguration() {
  return {
    workspace: {
      version: 1,
      cli: { analytics: false, packageManager: 'npm' },
      projects: {
        presentation: {
          projectType: 'application',
          root: '',
          sourceRoot: '',
          architect: {
            build: {
              builder: '@angular/build:application',
              options: {
                browser: 'presentation.tsx',
                index: { input: 'presentation.html', output: 'index.html' },
                tsConfig: 'tsconfig.presentation.json',
                outputPath: 'presentation-output',
                deployUrl: '/presentation-assets/',
                outputHashing: 'all',
                optimization: true,
                statsJson: true,
                allowedCommonJsDependencies: [
                  'react',
                  'react-dom/client',
                  'react/jsx-runtime',
                ],
              },
            },
          },
        },
      },
    },
    typescript: {
      compilerOptions: {
        target: 'ES2022',
        module: 'preserve',
        moduleResolution: 'bundler',
        lib: ['ES2022', 'DOM'],
        strict: true,
        skipLibCheck: false,
        isolatedModules: true,
        experimentalDecorators: true,
        importHelpers: true,
        jsx: 'react-jsx',
        esModuleInterop: true,
        types: [],
      },
      angularCompilerOptions: {
        strictInjectionParameters: true,
        strictInputAccessModifiers: true,
        strictTemplates: true,
      },
      files: ['presentation.tsx'],
    },
  };
}

export function assertTemplateDiagnostic(kind, output) {
  assert.doesNotMatch(
    output,
    /Cannot find module|Could not resolve|NG8001|NG8002/
  );
  assert.match(
    output,
    kind === 'missing'
      ? /NG8008[\s\S]*Required input 'snapshot'[\s\S]*MarkdownComponent/
      : /TS2322[\s\S]*Type 'string' is not assignable to type 'MarkdownSnapshot'/
  );
}

// Build only the already-installed consumer; packing and installation belong to
// verify-markdown. Angular compiles the decorated host and real APF templates.
export function buildPresentation(root, consumer, expected) {
  const sourceFiles = [
    'presentation.tsx',
    'presentation-default-transcript.tsx',
    'presentation-angular.ts',
    'presentation-state.ts',
    'presentation.html',
  ];
  for (const file of sourceFiles)
    cpSync(
      join(root, 'fixtures/react-parity/markdown', file),
      join(consumer, file)
    );
  const { workspace, typescript } = presentationConfiguration();
  const writeJson = (file, value) =>
    writeFileSync(join(consumer, file), JSON.stringify(value, null, 2) + '\n');
  writeJson('angular.json', workspace);
  writeJson('tsconfig.presentation.json', typescript);
  const types = checkTypes(consumer, 'tsconfig.presentation.json');
  assertInstalledInputs(
    consumer,
    types.map((file) => file.path),
    expected
  );
  for (const path of [
    'node_modules/@threadplane/content/src/markdown/index.d.ts',
    'node_modules/@threadplane/react/src/markdown/index.d.ts',
    'node_modules/@threadplane/react/src/chat/message-list.d.ts',
    'node_modules/@threadplane/react/src/chat/citations.d.ts',
    'node_modules/@threadplane/content/src/messages/create-message-content.d.ts',
    'node_modules/@threadplane/angular/types/threadplane-angular-markdown.d.ts',
  ])
    assert.ok(
      types.some((record) => record.path === path),
      'Installed presentation declaration required: ' + path
    );
  const negatives = {};
  for (const kind of ['missing', 'wrong']) {
    const file = `presentation-negative-${kind}.ts`;
    writeFileSync(
      join(consumer, file),
      `import { Component } from '@angular/core';
import { MarkdownComponent } from '@threadplane/angular/markdown';
@Component({selector:'negative-host',standalone:true,imports:[MarkdownComponent],template: \`<threadplane-markdown ${
        kind === 'wrong' ? '[snapshot]="value"' : ''
      } />\`})
export class NegativeHost { readonly value = 'not a snapshot'; }\n`
    );
    const config = `tsconfig.presentation-negative-${kind}.json`;
    writeJson(config, {
      ...typescript,
      compilerOptions: { ...typescript.compilerOptions, noEmit: true },
      files: [file],
    });
    const result = spawnSync(
      process.execPath,
      [
        'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js',
        '-p',
        config,
      ],
      {
        cwd: consumer,
        encoding: 'utf8',
        timeout: 60000,
      }
    );
    assert.equal(
      result.status,
      1,
      'Invalid Angular snapshot input must fail compilation'
    );
    const diagnostic = result.stdout + result.stderr;
    assertTemplateDiagnostic(kind, diagnostic);
    const log = `presentation-negative-${kind}.log`;
    writeFileSync(join(consumer, log), diagnostic);
    negatives[kind] = { diagnostic, file, config, log };
    sourceFiles.push(file, config, log);
  }
  console.log(
    runConsumer(
      process.execPath,
      ['node_modules/@angular/cli/bin/ng.js', 'build', 'presentation'],
      consumer
    )
  );
  const stats = json(join(consumer, 'presentation-output/stats.json'));
  const inputs = Object.keys(stats.inputs);
  assertInstalledInputs(consumer, inputs, expected);
  for (const file of [
    'presentation.tsx',
    'presentation-default-transcript.tsx',
    'presentation-angular.ts',
    'presentation-state.ts',
    'node_modules/@threadplane/react/src/markdown/markdown.js',
    'node_modules/@threadplane/react/src/chat/message-list.js',
    'node_modules/@threadplane/react/src/chat/citations.js',
    'node_modules/@threadplane/content/src/messages/create-message-content.js',
    'node_modules/@threadplane/angular/fesm2022/threadplane-angular-markdown.mjs',
    'node_modules/@threadplane/content/src/markdown/create-markdown.js',
    'node_modules/@threadplane/react/src/use-agent.js',
    'node_modules/@threadplane/angular/fesm2022/threadplane-angular.mjs',
  ])
    assert.ok(
      inputs.includes(file),
      `Installed presentation input required: ${file}`
    );
  assert.ok(
    inputs.some((path) =>
      path.includes('node_modules/@cacheplane/partial-markdown/')
    )
  );
  const outputDirectory = join(consumer, 'presentation-output');
  const stylesheetInput = 'node_modules/@threadplane/react/src/chat/styles.css';
  assertInstalledInputs(consumer, [stylesheetInput], expected);
  const stylesheetOutput =
    'presentation-output/browser/default-transcript-chat.css';
  assert.equal(existsSync(join(consumer, stylesheetOutput)), false);
  cpSync(join(consumer, stylesheetInput), join(consumer, stylesheetOutput));
  assert.deepEqual(
    readFileSync(join(consumer, stylesheetOutput)),
    readFileSync(join(consumer, stylesheetInput))
  );
  const stylesheet = {
    input: {
      path: stylesheetInput,
      sha256: sha256(readFileSync(join(consumer, stylesheetInput))),
    },
    output: {
      path: stylesheetOutput,
      sha256: sha256(readFileSync(join(consumer, stylesheetOutput))),
    },
  };
  for (const file of ['failure.png', 'success.svg'])
    assert.equal(
      existsSync(join(outputDirectory, 'browser', file)),
      false,
      'Owned image fixture must not overwrite an emitted output'
    );
  // A successful HTTP response with invalid image bytes triggers deterministic
  // decoding failure without a console/network error or external request.
  writeFileSync(
    join(outputDirectory, 'browser/failure.png'),
    'owned invalid image bytes'
  );
  writeFileSync(
    join(outputDirectory, 'browser/success.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="teal"/></svg>'
  );
  const outputs = fileHashes(outputDirectory).map((record) => ({
    ...record,
    path: 'presentation-output/' + record.path,
  }));
  return {
    inputs,
    stylesheet,
    types,
    negatives,
    outputs,
    inputHashes: [...inputs, stylesheetInput].map((path) => ({
      path,
      sha256: sha256(readFileSync(resolve(consumer, path))),
    })),
    files: [...sourceFiles, 'angular.json', 'tsconfig.presentation.json'].map(
      (path) => ({ path, sha256: sha256(readFileSync(join(consumer, path))) })
    ),
    shell: 'presentation-output/browser/index.html',
    assets: outputs.filter(
      (record) =>
        record.path.startsWith('presentation-output/browser/') &&
        !record.path.endsWith('/index.html')
    ),
  };
}

function assertDefaultTranscript(base, proof, provenance) {
  const required = [
    ['inputs', 'presentation-default-transcript.tsx'],
    ...['message-list', 'citations'].flatMap((name) => [
      ['inputs', `node_modules/@threadplane/react/src/chat/${name}.js`],
      ['types', `node_modules/@threadplane/react/src/chat/${name}.d.ts`],
    ]),
    [
      'inputs',
      'node_modules/@threadplane/content/src/messages/create-message-content.js',
    ],
    [
      'types',
      'node_modules/@threadplane/content/src/messages/create-message-content.d.ts',
    ],
  ];
  for (const [kind, path] of required)
    assert.ok(
      proof[kind]?.some(
        (record) => (typeof record === 'string' ? record : record.path) === path
      ),
      'Required default transcript input: ' + path
    );
  assert.equal(
    proof.stylesheet?.input.path,
    'node_modules/@threadplane/react/src/chat/styles.css',
    'Required installed stylesheet input'
  );
  assert.equal(
    proof.stylesheet?.output.path,
    'presentation-output/browser/default-transcript-chat.css',
    'Required isolated stylesheet output'
  );
  assert.equal(
    proof.stylesheet.input.sha256,
    proof.stylesheet.output.sha256,
    'Copied stylesheet bytes must match installed input'
  );
  for (const [records, record] of [
    [proof.inputHashes, proof.stylesheet.input],
    [proof.outputs, proof.stylesheet.output],
  ])
    assert.ok(
      records?.some(
        (item) => item.path === record.path && item.sha256 === record.sha256
      ),
      'Stylesheet hash inventory required'
    );
  const installedStylesheet = realpathSync(join(base, proof.stylesheet.input.path));
  assert.ok(installedStylesheet.startsWith(base + '/node_modules/@threadplane/react/'), 'Installed stylesheet path escapes retained package');
  assert.equal(
    sha256(readFileSync(installedStylesheet)),
    proof.stylesheet.input.sha256,
    'Retained installed stylesheet bytes must match input hash'
  );
  assert.ok(provenance.frozen.some(record =>
    record.path === 'consumer/' + proof.stylesheet.input.path &&
    record.sha256 === proof.stylesheet.input.sha256
  ), 'Installed stylesheet input requires frozen record');
}

// The trusted verifier chooses its fixture scope; retained metadata cannot
// downgrade Markdown's installed default-transcript and stylesheet requirements.
export function readPresentation(directory, provenance, { profile = 'markdown' } = {}) {
  assert.ok(
    ['markdown', 'a2ui-surfaces', 'render-state', 'react-readiness'].includes(profile),
    'Unknown presentation reader profile: ' + profile
  );
  if (!provenance.presentation) return undefined; // Historical owner-only proofs.
  const proof = provenance.presentation;
  const base = realpathSync(join(directory, 'consumer'));
  if (profile === 'markdown') assertDefaultTranscript(base, proof, provenance);
  const safePath = (path) => {
    assert.ok(
      typeof path === 'string' &&
        path.startsWith('presentation-output/') &&
        !path
          .split('/')
          .some((part) => !part || part === '.' || part === '..') &&
        !path.includes('\\'),
      'Invalid presentation path'
    );
    const actual = realpathSync(join(base, path));
    assert.ok(
      actual.startsWith(base + '/presentation-output/'),
      'Presentation path escapes retained outputs'
    );
    return actual;
  };
  for (const record of [...proof.outputs, ...proof.assets])
    safePath(record.path);
  safePath(proof.shell);
  assert.deepEqual(
    fileHashes(join(base, 'presentation-output')).map((record) => ({
      ...record,
      path: 'presentation-output/' + record.path,
    })),
    proof.outputs,
    'Complete presentation outputs must match retained bytes'
  );
  const read = (path) => {
    const bytes = readFileSync(safePath(path));
    assert.equal(
      sha256(bytes),
      provenance.frozen.find((record) => record.path === 'consumer/' + path)
        ?.sha256,
      'Presentation served bytes require matching frozen record: ' + path
    );
    return bytes;
  };
  for (const record of proof.outputs) read(record.path);
  const expectedAssets = proof.outputs.filter(
    (record) =>
      record.path.startsWith('presentation-output/browser/') &&
      record.path !== proof.shell
  );
  assert.deepEqual(
    proof.assets,
    expectedAssets,
    'Presentation asset allowlist equals all browser outputs'
  );
  assert.equal(
    proof.shell,
    'presentation-output/browser/index.html',
    'Angular generated shell required'
  );
  const types = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.json': 'application/json',
    '.txt': 'text/plain',
  };
  return {
    shell: read(proof.shell),
    assets: Object.fromEntries(
      proof.assets.map((record) => {
        const name = record.path.slice('presentation-output/browser/'.length);
        const extension = name.slice(name.lastIndexOf('.'));
        assert.ok(
          types[extension],
          'Known presentation asset type required: ' + name
        );
        return [
          '/presentation-assets/' + name,
          [types[extension], read(record.path)],
        ];
      })
    ),
  };
}

// `@threadplane/angular` holds the chat UI, whose required peers and
// dependencies install with it in every consumer that installs Angular.
export const presentationSeeds = [
  '@json-render/core',
  '@cacheplane/json-stream',
  '@cacheplane/partial-json',
  '@cacheplane/partial-markdown',
  '@angular/router',
  'marked',
  'zod',
  '@angular/core',
  '@angular/common',
  '@angular/compiler',
  '@angular/platform-browser',
  'react',
  'react-dom',
  'rxjs',
  'tslib',
  '@types/react',
  '@types/react-dom',
  '@types/node',
  'typescript',
  '@angular/cli',
  '@angular/build',
  '@angular/compiler-cli',
];
// The mixed native build uses the same exact framework/build roots as Markdown.
export const a2uiSurfacesPresentationSeeds = Object.freeze([...presentationSeeds]);
// Mixed data-only borrowers need both frameworks/build tooling. The installed
// React manifest still brings its required SDK dependency into the lock, but
// neither SDK nor content parsers may enter this presentation's runtime graph.
export const renderStatePresentationSeeds = Object.freeze([...presentationSeeds]);
export const reactLanggraphPresentationSeeds = [
  '@json-render/core',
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
export const reactAgUiPresentationSeeds = reactLanggraphPresentationSeeds.map(
  (name) => (name === '@langchain/langgraph-sdk' ? '@ag-ui/client' : name)
);
export const reactRenderPresentationSeeds = reactLanggraphPresentationSeeds.map(
  (name) =>
    name === '@langchain/langgraph-sdk' ? '@cacheplane/partial-json' : name
);
// `@threadplane/angular` holds the chat UI, whose required peers and
// dependencies install with it.
export const angularLanggraphPresentationSeeds = [
  '@cacheplane/json-stream',
  '@cacheplane/partial-json',
  '@cacheplane/partial-markdown',
  '@angular/router',
  '@json-render/core',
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
export const angularFoundationPresentationSeeds = angularLanggraphPresentationSeeds.filter(
  (name) => name !== '@langchain/langgraph-sdk'
);
const localNames = [
  '@threadplane/content',
  '@threadplane/core',
  '@threadplane/react',
  '@threadplane/angular',
];
function isReactAgUiProfile(profile) {
  return profile === 'react-ag-ui' || profile === 'react-native-a2ui-ag-ui';
}
function presentationLocals(profile) {
  assert.ok(
    [
      'markdown',
      'a2ui-surfaces',
      'render-state',
      'react-langgraph',
      'react-native-a2ui-langgraph',
      'react-native-a2ui-ag-ui',
      'angular-langgraph',
      'angular-foundation',
      'react-ag-ui',
      'react-render',
    ].includes(profile),
    `Unknown presentation profile: ${profile}`
  );
  // `@threadplane/angular` requires a2ui and telemetry for its chat UI.
  const angularChatLocals = ['@threadplane/a2ui', '@threadplane/telemetry'];
  if (
    profile === 'markdown' ||
    profile === 'render-state' ||
    profile === 'a2ui-surfaces'
  )
    return [...localNames, ...angularChatLocals];
  if (profile === 'react-native-a2ui-langgraph')
    return ['core', 'content', 'a2ui', 'react', 'langgraph'].map(
      (name) => '@threadplane/' + name
    );
  if (profile === 'react-native-a2ui-ag-ui')
    return ['core', 'content', 'a2ui', 'react', 'ag-ui'].map(
      (name) => '@threadplane/' + name
    );
  if (profile === 'react-render')
    return localNames.filter((name) => name !== '@threadplane/angular');
  if (profile === 'angular-foundation')
    return [...localNames.filter((name) => name !== '@threadplane/react'), ...angularChatLocals];
  const excluded =
    profile === 'react-langgraph' || isReactAgUiProfile(profile)
      ? '@threadplane/angular'
      : '@threadplane/react';
  return [
    ...localNames.filter((name) => name !== excluded),
    ...(excluded === '@threadplane/react' ? angularChatLocals : []),
    isReactAgUiProfile(profile) ? '@threadplane/ag-ui' : '@threadplane/langgraph',
  ];
}

// A framework package installs its own published dependencies with it.
function selectedLocals(profile, manifestOf) {
  const locals = new Set(presentationLocals(profile));
  for (const name of locals)
    for (const project of publishedDependencies(manifestOf(name) ?? {})) {
      assert.ok(
        packedProjects.includes(project),
        `No local artifact policy for ${project}`
      );
      locals.add('@threadplane/' + project);
    }
  return [...locals];
}
const packedManifest = (specifier) =>
  specifier &&
  JSON.parse(
    execFileSync('tar', ['-xOzf', specifier.slice(5), 'package/package.json'], {
      encoding: 'utf8',
    })
  );

function assertPresentationPackages(
  packages,
  profile,
  locals,
  sdkPackages = {}
) {
  const sdkNames = new Set(
    Object.keys(sdkPackages).map((path) => path.split('node_modules/').at(-1))
  );
  for (const path of Object.keys(packages)) {
    if (!path) continue;
    const name = path.split('node_modules/').at(-1);
    if (['react-langgraph', 'react-native-a2ui-langgraph', 'react-native-a2ui-ag-ui', 'react-ag-ui', 'react-render'].includes(profile))
      assert.ok(
        !/^@(?:angular|angular-devkit)\//.test(name) &&
          ![
            '@schematics/angular',
            '@analogjs/vite-plugin-angular',
            'ng-packagr',
            '@nx/angular',
          ].includes(name),
        `Unexpected Angular package: ${name}`
      );
    if (profile === 'angular-langgraph' || profile === 'angular-foundation')
      assert.ok(
        !['react', 'react-dom', '@types/react', '@types/react-dom'].includes(
          name
        ),
        `Unexpected React package: ${name}`
      );
    const backend =
      /^@(?:langchain|ag-ui)\//.test(name) ||
      ['langchain', '@mastra/client-js'].includes(name);
    assert.ok(
      (!backend ||
        (profile !== 'markdown' && profile !== 'a2ui-surfaces' && profile !== 'render-state' && profile !== 'react-render' && profile !== 'angular-foundation' &&
          name.startsWith(
            isReactAgUiProfile(profile) ? '@ag-ui/' : '@langchain/'
          ) &&
          sdkNames.has(name))) &&
        (profile === 'markdown' ||
          !['openai', '@anthropic-ai/sdk'].includes(name)),
      `Unexpected backend SDK: ${name}`
    );
    if (name.startsWith('@threadplane/'))
      assert.ok(locals.includes(name), `Unexpected local package: ${name}`);
  }
}
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const integrity = (path) =>
  'sha512-' + createHash('sha512').update(readFileSync(path)).digest('base64');

// Mirror only the reviewed workspace patches required by the Angular CLI
// closure. Keep unrelated versions of the same packages on their own ranges.
function presentationOverrides(seeds, profile) {
  if (isReactAgUiProfile(profile)) return { rxjs: '~7.8.0' };
  if (!seeds.includes('@angular/build')) return {};
  return {
    'semver@7.7.4': '7.8.6',
    'rolldown@1.0.0-rc.4': '1.5.1',
    'tar@^7.4.3': '8.1.10',
    'tar@^7.5.4': '8.1.10',
    'css-what@^7.0.0': '8.1.0',
    'glob@^13.0.0': '15.0.8',
    // npm 10 re-resolves a nested 10.x during ci with range-qualified
    // keys. The isolated Angular graph has a single reviewed matcher.
    minimatch: '11.0.18',
  };
}

// Selection only: npm owns installation. Keep the original physical records,
// including optional binaries for other platforms; never flatten or re-resolve.
export function selectPresentationLock(
  lock,
  seeds = presentationSeeds,
  effectiveRanges = presentationOverrides(seeds)
) {
  assert.equal(lock.lockfileVersion, 3, 'Root lock v3 required');
  const packages = lock.packages,
    selected = {};
  const todo = seeds.map((name) => 'node_modules/' + name);
  const resolveDependency = (owner, name) => {
    let parent = owner;
    while (parent) {
      const path = `${parent}/node_modules/${name}`;
      if (packages[path]) return path;
      const index = parent.lastIndexOf('/node_modules/');
      parent = index < 0 ? '' : parent.slice(0, index);
    }
    const path = 'node_modules/' + name;
    if (packages[path]) return path;
  };
  while (todo.length) {
    const path = todo.shift();
    if (selected[path]) continue;
    const pkg = packages[path];
    assert.ok(pkg, `Missing locked root/selected vendor ${path}`);
    assert.ok(
      !pkg.link && pkg.version && pkg.resolved && pkg.integrity,
      `External registry record required: ${path}`
    );
    selected[path] = structuredClone(pkg);
    const required = {
      ...pkg.dependencies,
      ...Object.fromEntries(
        Object.entries(pkg.peerDependencies ?? {}).filter(
          ([name]) => !pkg.peerDependenciesMeta?.[name]?.optional
        )
      ),
    };
    for (const [name, range] of Object.entries({
      ...required,
      ...pkg.optionalDependencies,
    })) {
      const target = resolveDependency(path, name);
      if (!target && Object.hasOwn(pkg.optionalDependencies ?? {}, name))
        continue;
      assert.ok(target, `Missing locked dependency ${name} of ${path}`);
      const expected = effectiveRange(effectiveRanges, name, range);
      assert.ok(
        satisfies(packages[target].version, expected),
        `Locked ${target}@${packages[target].version} must satisfy ${expected}`
      );
      todo.push(target);
    }
  }
  return selected;
}

// Physical duplicates/hoisting are irrelevant only when the whole record agrees.
// Keep same-name/version records with different edges distinct, including cycles.
export function canonicalVendorGraph(
  lock,
  seeds = presentationSeeds,
  effectiveRanges = presentationOverrides(seeds)
) {
  // Only explicitly present local optional peers contribute edges. This keeps
  // partial profiles isolated while validating selected feature peer ranges.
  const packages = Object.fromEntries(
    Object.entries(lock.packages).map(([path, record]) => {
      const selected = Object.keys(record.peerDependencies ?? {}).filter(
        (name) => name.startsWith('@threadplane/') &&
          record.peerDependenciesMeta?.[name]?.optional &&
          lock.packages['node_modules/' + name]
      );
      if (!selected.length) return [path, record];
      return [path, {
        ...record,
        peerDependenciesMeta: {
          ...record.peerDependenciesMeta,
          ...Object.fromEntries(selected.map((name) => [name, {
            ...record.peerDependenciesMeta[name], optional: false,
          }])),
        },
      }];
    })
  );
  const records = lockedVendorGraph({ ...lock, packages }, seeds, effectiveRanges).map(
    (record) => ({
      ...record,
      dependencies: Object.fromEntries(
        Object.entries(record.dependencies).sort(([a], [b]) =>
          a.localeCompare(b)
        )
      ),
    })
  );
  return [...new Set(records.map((record) => JSON.stringify(record)))]
    .sort()
    .map((record) => JSON.parse(record));
}

export function derivePresentationConsumer(
  rootLock,
  tarballs,
  seeds = presentationSeeds,
  profile = 'markdown'
) {
  const locals = selectedLocals(profile, (name) =>
    packedManifest(tarballs[name])
  );
  assert.deepEqual(
    Object.keys(tarballs).sort(),
    [...locals].sort(),
    profile === 'markdown'
      ? 'Exactly six Markdown foundation tarballs required'
      : profile === 'a2ui-surfaces'
      ? 'Exactly six A2UI surfaces tarballs required'
      : profile === 'render-state'
      ? 'Exactly six render-state tarballs required'
      : profile === 'react-native-a2ui-langgraph'
      ? 'Exactly five native React A2UI LangGraph tarballs required'
      : profile === 'react-native-a2ui-ag-ui'
      ? 'Exactly five native React A2UI AG-UI tarballs required'
      : profile === 'react-render'
      ? 'Exactly React, core and content static tarballs required'
      : profile === 'angular-foundation'
      ? 'Exactly Angular, core, content, a2ui and telemetry tarballs required'
      : `Exactly ${
          profile === 'react-langgraph' || isReactAgUiProfile(profile)
            ? 'React, core, content'
            : 'Angular, core, content, a2ui, telemetry'
        } and ${
          isReactAgUiProfile(profile) ? 'AG-UI' : 'LangGraph'
        } candidate tarballs required`
  );
  const effectiveRanges = presentationOverrides(seeds, profile);
  const selected = selectPresentationLock(rootLock, seeds, effectiveRanges);
  if (profile !== 'markdown') {
    const react = ['react-langgraph', 'react-native-a2ui-langgraph', 'react-native-a2ui-ag-ui', 'react-ag-ui', 'react-render'].includes(profile);
    const selectedSeeds =
      profile === 'a2ui-surfaces'
        ? a2uiSurfacesPresentationSeeds
        : profile === 'render-state'
        ? renderStatePresentationSeeds
        : profile === 'react-render'
        ? reactRenderPresentationSeeds
        : profile === 'angular-foundation'
        ? angularFoundationPresentationSeeds
        : isReactAgUiProfile(profile)
        ? reactAgUiPresentationSeeds
        : react
        ? reactLanggraphPresentationSeeds
        : angularLanggraphPresentationSeeds;
    const framework = profile === 'a2ui-surfaces' ? 'A2UI surfaces' : profile === 'render-state' ? 'render-state' : react ? 'React' : profile === 'angular-foundation' ? 'Angular foundation' : 'Angular';
    assertPresentationPackages(
      selected,
      profile,
      locals,
      profile === 'a2ui-surfaces' || profile === 'render-state' || profile === 'react-render' || profile === 'angular-foundation' ? {} : selectPresentationLock(
        rootLock,
        [
          isReactAgUiProfile(profile)
            ? '@ag-ui/client'
            : '@langchain/langgraph-sdk',
        ],
        effectiveRanges
      )
    );
    for (const name of seeds)
      assert.ok(
        selectedSeeds.includes(name),
        `Unexpected selected ${framework} seed: ${name}`
      );
    assert.deepEqual(
      [...seeds].sort(),
      [...selectedSeeds].sort(),
      `Exactly ${
        profile === 'a2ui-surfaces' || profile === 'render-state' ? 'twenty-two' : react ? 'eleven' : profile === 'angular-foundation' ? 'eighteen' : 'nineteen'
      } selected ${framework} seeds required`
    );
  }
  const artifacts = localArtifactRecords(tarballs);
  const manifest = {
    name: `owned-${profile}-consumer`,
    version: '0.0.0',
    private: true,
    type: 'module',
    ...(Object.keys(effectiveRanges).length ? { overrides: effectiveRanges } : {}),
    dependencies: {
      ...Object.fromEntries(
        seeds.map((name) => [
          name,
          rootLock.packages['node_modules/' + name].version,
        ])
      ),
      ...tarballs,
    },
  };
  const localRecords = Object.fromEntries(
    Object.entries(artifacts).map(([name, { manifest }]) => {
      const record = {
        version: manifest.version,
        resolved: tarballs[name],
        integrity: integrity(tarballs[name].slice(5)),
      };
      for (const key of [
        'dependencies',
        'optionalDependencies',
        'peerDependencies',
        'peerDependenciesMeta',
        'engines',
        'bin',
        'os',
        'cpu',
        'libc',
      ])
        if (manifest[key] !== undefined)
          record[key] = structuredClone(manifest[key]);
      return ['node_modules/' + name, record];
    })
  );
  const lock = {
    name: manifest.name,
    version: manifest.version,
    lockfileVersion: 3,
    requires: true,
    packages: { '': manifest, ...selected, ...localRecords },
  };
  // This also checks that actual local manifest dependency and peer ranges fit.
  const graph = canonicalVendorGraph(
    lock,
    [...seeds, ...locals],
    effectiveRanges
  );
  return {
    profile,
    manifest,
    lock,
    seeds: [...seeds],
    graph,
    artifacts: Object.fromEntries(
      Object.entries(artifacts).map(([name, record]) => [name, record.files])
    ),
  };
}

function installedPackages(consumer) {
  const packages = {};
  const visit = (directory) => {
    if (!existsSync(join(consumer, directory))) return;
    for (const entry of readdirSync(join(consumer, directory), {
      withFileTypes: true,
    })) {
      if (entry.name.startsWith('.')) continue;
      const path = directory + '/' + entry.name;
      assert.equal(
        lstatSync(join(consumer, path)).isSymbolicLink(),
        false,
        `Installed package cannot be a link: ${path}`
      );
      if (entry.name.startsWith('@')) {
        visit(path);
        continue;
      }
      if (!entry.isDirectory()) continue;
      const manifest = json(join(consumer, path, 'package.json'));
      assert.equal(
        manifest.name,
        path.split('node_modules/').at(-1),
        `Installed package identity: ${path}`
      );
      packages[path] = manifest;
      visit(path + '/node_modules');
    }
  };
  visit('node_modules');
  return packages;
}

export function assertPresentationInstallation(consumer, derived, tarballs) {
  const { lock, seeds, artifacts } = derived;
  const profile = derived.profile ?? 'markdown';
  const effectiveRanges = presentationOverrides(seeds, profile);
  if (Object.keys(effectiveRanges).length)
    assert.deepEqual(derived.manifest.overrides, effectiveRanges);
  const locals = selectedLocals(
    profile,
    (name) => lock.packages['node_modules/' + name]
  );
  assertLocalResolutions(consumer, lock, tarballs);
  for (const [name, specifier] of Object.entries(tarballs)) {
    const record = lock.packages['node_modules/' + name];
    assert.ok(record, `Missing local lock record ${name}`);
    assert.equal(
      record.integrity,
      integrity(specifier.slice(5)),
      `Selected tarball integrity: ${name}`
    );
  }
  assertInstalledArtifacts(consumer, artifacts);
  const actual = { packages: installedPackages(consumer) };
  for (const name of seeds) {
    assert.equal(
      lock.packages[''].dependencies[name],
      derived.manifest.dependencies[name],
      `Locked root selection: ${name}`
    );
    assert.equal(
      actual.packages['node_modules/' + name]?.version,
      derived.manifest.dependencies[name],
      `Installed root selection: ${name}`
    );
  }
  assertPresentationPackages(
    actual.packages,
    profile,
    locals,
    profile !== 'markdown' && profile !== 'a2ui-surfaces' && profile !== 'render-state' && profile !== 'react-render' && profile !== 'angular-foundation'
      ? selectPresentationLock(
          lock,
          [
            isReactAgUiProfile(profile)
              ? '@ag-ui/client'
              : '@langchain/langgraph-sdk',
          ],
          effectiveRanges
        )
      : {}
  );
  const graph = canonicalVendorGraph(
    actual,
    [...seeds, ...locals],
    effectiveRanges
  );
  assert.deepEqual(
    graph,
    derived.graph,
    'Actual installed required graph equals complete locked graph'
  );
  if (profile !== 'markdown') {
    // Include optional platform packages in the allowlist, but do not require
    // another platform's binaries to be installed. Hoisted duplicates still
    // have to agree with a complete selected record, including every edge.
    const allSeeds = (packages) =>
      Object.keys(packages)
        .filter(Boolean)
        .map((path) => path.slice('node_modules/'.length));
    const allowed = new Set(
      canonicalVendorGraph(lock, allSeeds(lock.packages), effectiveRanges).map(
        (record) => JSON.stringify(record)
      )
    );
    for (const record of canonicalVendorGraph(
      actual,
      allSeeds(actual.packages),
      effectiveRanges
    ))
      assert.ok(
        allowed.has(JSON.stringify(record)),
        `Unexpected installed record: ${record.name}@${record.version}`
      );
  }
  return {
    externalRecords: Object.keys(lock.packages).filter(
      (path) => path && !path.startsWith('node_modules/@threadplane/')
    ).length,
    optionalRecords: Object.values(lock.packages).filter(
      (record) => record.optional
    ).length,
    requiredPhysicalRecords: lockedVendorGraph(actual, seeds, effectiveRanges)
      .length,
    requiredCanonicalRecords: canonicalVendorGraph(
      actual,
      seeds,
      effectiveRanges
    ).length,
    graph,
  };
}

export function installPresentationConsumer(
  consumer,
  rootLock,
  tarballs,
  { seeds = presentationSeeds, profile = 'markdown', env } = {}
) {
  assert.equal(
    existsSync(join(consumer, 'node_modules')),
    false,
    'Fresh isolated consumer required'
  );
  const derived = derivePresentationConsumer(
    rootLock,
    tarballs,
    seeds,
    profile
  );
  for (const [file, value] of [
    ['package.json', derived.manifest],
    ['package-lock.json', derived.lock],
  ])
    writeFileSync(join(consumer, file), JSON.stringify(value, null, 2) + '\n');
  const before = sha256(readFileSync(join(consumer, 'package-lock.json')));
  console.log(
    runConsumer(
      'npm',
      ['ci', '--ignore-scripts', '--no-audit', '--no-fund'],
      consumer,
      env
    )
  );
  assert.equal(
    sha256(readFileSync(join(consumer, 'package-lock.json'))),
    before,
    'npm ci preserves derived lock bytes'
  );
  const proof = assertPresentationInstallation(consumer, derived, tarballs);
  return {
    ...proof,
    profile: derived.profile,
    seeds: derived.seeds,
    derivedLockSha256: before,
    artifacts: derived.artifacts,
  };
}
