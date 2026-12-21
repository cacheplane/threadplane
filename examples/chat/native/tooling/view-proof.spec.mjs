import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { hash } from './retained-build.mjs';
import { readViewProof } from './view-proof.mjs';

function fixture(t, framework) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'native-view-record-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const angular = framework === 'angular';
  const entry = 'view-proof/entry.' + (angular ? 'ts' : 'tsx');
  const app = angular ? 'angular/src/app.component.ts' : 'react/src/app.tsx';
  const compiler = 'node_modules/typescript/bin/tsc';
  const ngc = 'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js';
  const bundler = angular
    ? 'node_modules/@angular/cli/bin/ng.js'
    : 'node_modules/vite/bin/vite.js';
  const tools = angular
    ? ['typescript', '@angular/compiler-cli', '@angular/cli', '@angular/build']
    : ['typescript', 'vite'];
  const packages = [
    ...(!angular ? ['@threadplane/a2ui'] : []),
    ...tools,
    ...(angular
      ? ['@angular/core', '@angular/platform-browser']
      : ['react', 'react-dom']),
    '@langchain/langgraph-sdk',
    '@threadplane/core',
    '@threadplane/content',
    '@threadplane/langgraph',
    '@threadplane/' + framework,
  ];
  const runtime = [
    ...(!angular
      ? [
          'view-proof/view-owner.react.ts',
          'react/src/application.ts',
          'react/src/a2ui-message-content.ts',
          'react/src/a2ui-trip-catalog.ts',
          'node_modules/@threadplane/content/src/a2ui/create-surfaces.js',
      'node_modules/@threadplane/a2ui/src/v1/index.js',
        ]
      : []),
    entry,
    'view-proof/view-owner.ts',
    app,
    'shared/application.ts',
    'shared/message-content.ts',
    'node_modules/@threadplane/langgraph/src/runtime/create-session.js',
    'node_modules/@threadplane/content/src/markdown/create-markdown.js',
    'node_modules/@threadplane/content/src/messages/create-message-content.js',
    ...(angular
      ? [
          'angular/src/application.token.ts',
          ...[
            'threadplane-angular',
            'threadplane-angular-markdown',
            'threadplane-angular-chat',
          ].map(
            (n) => 'node_modules/@threadplane/angular/fesm2022/' + n + '.mjs'
          ),
        ]
      : [
          'use-agent.js',
          'markdown/markdown.js',
          'markdown/inline-citation.js',
          'markdown/inline-preview.js',
          'markdown/preview-position.js',
          'chat/tool-observation.js',
          'chat/message-list.js',
          'chat/chat-message.js',
          'chat/reasoning.js',
          'chat/approval-card.js',
          'chat/message-actions.js',
          'chat/citations.js',
          'chat/text-transcript.js',
          'chat/suggestions.js',
          'chat/error.js',
          'chat/typing-indicator.js',
          'chat/scroll-bubble.js',
          'chat/citation-preview.js',
          'render/render-spec.js',
        ].map((n) => 'node_modules/@threadplane/react/src/' + n)),
  ];
  const types = [
    ...(!angular
      ? [
          'node_modules/@threadplane/content/src/a2ui/create-surfaces.d.ts',
          'node_modules/@threadplane/a2ui/src/index.d.ts',
        ]
      : []),
    ...runtime.filter((p) => !p.endsWith('.js') && !p.endsWith('.mjs')),
    'node_modules/@threadplane/langgraph/src/runtime/create-session.d.ts',
    'node_modules/@threadplane/content/src/markdown/create-markdown.d.ts',
    'node_modules/@threadplane/content/src/messages/create-message-content.d.ts',
    ...(angular
      ? [
          'threadplane-angular',
          'threadplane-angular-markdown',
          'threadplane-angular-chat',
        ].map((n) => 'node_modules/@threadplane/angular/types/' + n + '.d.ts')
      : [
          'node_modules/@threadplane/react/src/render/render-spec.d.ts',
          'node_modules/@threadplane/react/src/chat/citations.d.ts',
          'node_modules/@threadplane/react/src/chat/chat-message.d.ts',
          'node_modules/@threadplane/react/src/chat/text-transcript.d.ts',
          'node_modules/@threadplane/react/src/chat/suggestions.d.ts',
          'node_modules/@threadplane/react/src/chat/error.d.ts',
          'node_modules/@threadplane/react/src/chat/typing-indicator.d.ts',
          'node_modules/@threadplane/react/src/chat/scroll-bubble.d.ts',
          'node_modules/@threadplane/react/src/chat/citation-preview.d.ts',
          'node_modules/@threadplane/react/src/markdown/inline-preview.d.ts',
          'node_modules/@threadplane/react/src/markdown/preview-position.d.ts',
        ]),
  ];
  const configs = ['view-proof/tsconfig.json', framework + '/tsconfig.json'];
  const buildConfig =
    'view-proof/' + (angular ? 'angular.json' : 'vite.config.mjs');
  const bytes = Object.fromEntries(
    [
      ...new Set([
        ...runtime,
        ...types,
        compiler,
        bundler,
        ...(angular ? [ngc] : []),
        ...configs,
        buildConfig,
        'view-proof/index.html',
      ]),
    ].map((p) => [p, p])
  );
  bytes['view-proof/tsconfig.json'] = JSON.stringify({
    extends: '../' + framework + '/tsconfig.json',
    compilerOptions: { noEmit: true },
    files: ['entry.' + (angular ? 'ts' : 'tsx')],
  });
  bytes[framework + '/tsconfig.json'] = readFileSync(
    new URL('../' + framework + '/tsconfig.json', import.meta.url),
    'utf8'
  );
  if (angular)
    bytes[buildConfig] = JSON.stringify({
      version: 1,
      cli: { analytics: false, packageManager: 'npm' },
      projects: {
        'native-view-proof': {
          projectType: 'application',
          root: '',
          architect: {
            build: {
              builder: '@angular/build:application',
              options: {
                browser: 'entry.ts',
                index: 'index.html',
                tsConfig: 'tsconfig.json',
                outputPath: 'output',
                styles: ['../angular/src/styles.css'],
                statsJson: true,
                optimization: true,
                outputHashing: 'all',
                sourceMap: false,
              },
            },
          },
        },
      },
    });
  for (const p of packages)
    bytes['node_modules/' + p + '/package.json'] = JSON.stringify({
      name: p,
      version: '1.0.0',
    });
  const inputs = Object.fromEntries(
    Object.entries(bytes).map(([p, b]) => [p, hash(b)])
  );
  const record = {
    version: 2,
    framework,
    profile: angular ? 'angular-langgraph' : 'react-native-a2ui-langgraph',
    ...(!angular
      ? {
          reactHelper: {
            path: 'examples/chat/native/tooling/view-owner.react.ts',
            sha256: inputs['view-proof/view-owner.react.ts'],
          },
        }
      : {}),
    entry,
    source: {
      path:
        'examples/chat/native/tooling/view-entry.' +
        (angular ? 'angular.ts' : 'tsx'),
      sha256: inputs[entry],
    },
    helper: {
      path: 'examples/chat/native/tooling/view-owner.ts',
      sha256: inputs['view-proof/view-owner.ts'],
    },
    compiler: {
      executable: compiler,
      executableSha256: inputs[compiler],
      inputs: types,
      configurations: Object.fromEntries(configs.map((p) => [p, inputs[p]])),
      ...(angular
        ? {
            angular: {
              executable: ngc,
              executableSha256: inputs[ngc],
              strictTemplates: true,
            },
          }
        : {}),
    },
    bundler: {
      executable: bundler,
      executableSha256: inputs[bundler],
      configurations: { [buildConfig]: inputs[buildConfig] },
      ...(angular
        ? {
            virtualInputs: {
              'angular:styles/global:styles': { bytes: 1, imports: [] },
            },
          }
        : {}),
    },
    packages: Object.fromEntries(packages.map((p) => [p, '1.0.0'])),
    tools: Object.fromEntries(
      tools.map((p) => [
        'node_modules/' + p + '/package.json',
        inputs['node_modules/' + p + '/package.json'],
      ])
    ),
    runtime,
    inputs,
    outputs: { 'index.html': hash('checked HTML') },
  };
  for (const [p, b] of Object.entries(bytes)) {
    mkdirSync(dirname(join(root, 'inputs', p)), { recursive: true });
    writeFileSync(join(root, 'inputs', p), b);
  }
  mkdirSync(join(root, 'output'));
  writeFileSync(join(root, 'output/index.html'), 'checked HTML');
  const save = () =>
    writeFileSync(join(root, 'view.json'), JSON.stringify(record));
  save();
  return { root, record, save };
}

for (const [name, path, change] of [
  [
    'non-strict authored types',
    'angular/tsconfig.json',
    (c) => (c.compilerOptions.strict = false),
  ],
  [
    'skipped library checks',
    'angular/tsconfig.json',
    (c) => (c.compilerOptions.skipLibCheck = true),
  ],
  [
    'non-strict templates',
    'angular/tsconfig.json',
    (c) => (c.angularCompilerOptions.strictTemplates = false),
  ],
  [
    'production proof entry',
    'view-proof/tsconfig.json',
    (c) => (c.files = ['../angular/src/main.ts']),
  ],
  [
    'uncompiled builder',
    'view-proof/angular.json',
    (c) =>
      (c.projects['native-view-proof'].architect.build.builder = 'vite:build'),
  ],
])
  test('Angular rejects ' + name + ' with self-consistent byte hashes', (t) => {
    const f = fixture(t, 'angular');
    const p = join(f.root, 'inputs', path),
      c = JSON.parse(readFileSync(p));
    change(c);
    const bytes = JSON.stringify(c);
    writeFileSync(p, bytes);
    f.record.inputs[path] = hash(bytes);
    for (const mapping of [
      f.record.compiler.configurations,
      f.record.bundler.configurations,
    ])
      if (mapping[path]) mapping[path] = hash(bytes);
    f.save();
    assert.throws(() => readViewProof(f.root));
  });

for (const framework of ['react', 'angular']) {
  test(`${framework} rejects an unclaimed input even with matching retained bytes`, (t) => {
    const f = fixture(t, framework),
      path = 'shared/unclaimed.ts',
      bytes = 'unclaimed source';
    writeFileSync(join(f.root, 'inputs', path), bytes);
    f.record.inputs[path] = hash(bytes);
    f.save();
    assert.throws(() => readViewProof(f.root), /input inventory/);
  });
  test(`${framework} selected view reads immutable checked buffers`, (t) => {
    const f = fixture(t, framework);
    const checked = readViewProof(f.root);
    assert.equal(checked.framework, framework);
    checked.readOutput('index.html').fill(0);
    assert.equal(checked.readOutput('index.html').toString(), 'checked HTML');
    writeFileSync(join(f.root, 'output/index.html'), 'changed');
    assert.equal(checked.readOutput('index.html').toString(), 'checked HTML');
    assert.throws(() => readViewProof(f.root), /inventory/);
  });
  for (const [name, mutate] of [
    ['unknown framework', (r) => (r.framework = 'vue')],
    ['missing framework', (r) => delete r.framework],
    [
      'opposite framework',
      (r) => (r.framework = framework === 'react' ? 'angular' : 'react'),
    ],
    [
      'wrong compiler',
      (r) => (r.compiler.executable = 'node_modules/fake/tsc'),
    ],
    ['missing compiler config', (r) => (r.compiler.configurations = {})],
    ['missing builder config', (r) => (r.bundler.configurations = {})],
    [
      'wrong builder',
      (r) => (r.bundler.executable = 'node_modules/fake/build'),
    ],
    [
      'missing installed package',
      (r) => delete r.packages['@threadplane/content'],
    ],
    [
      'opposite local package',
      (r) =>
        (r.packages[
          '@threadplane/' + (framework === 'react' ? 'angular' : 'react')
        ] = '1'),
    ],
    [
      'missing owner runtime',
      (r) =>
        (r.runtime = r.runtime.filter((p) => p !== 'shared/application.ts')),
    ],
    [
      'missing SDK runtime',
      (r) =>
        (r.runtime = r.runtime.filter(
          (p) => !p.endsWith('runtime/create-session.js')
        )),
    ],
    [
      'production bootstrap',
      (r) =>
        r.runtime.push(
          framework + '/src/main.' + (framework === 'react' ? 'tsx' : 'ts')
        ),
    ],
    ['unsafe input', (r) => (r.inputs['../escape'] = hash('x'))],
    [
      'unknown proof input',
      (r) => (r.inputs['view-proof/unknown.ts'] = hash('x')),
    ],
    [
      'wrong source',
      (r) => (r.source.path = 'examples/chat/native/tooling/other.ts'),
    ],
    ['missing helper', (r) => delete r.inputs['view-proof/view-owner.ts']],
    [
      'missing shared message projection runtime',
      (r) =>
        (r.runtime = r.runtime.filter(
          (p) => !p.endsWith('messages/create-message-content.js')
        )),
    ],
    [
      'missing shared message projection declarations',
      (r) =>
        (r.compiler.inputs = r.compiler.inputs.filter(
          (p) => !p.endsWith('messages/create-message-content.d.ts')
        )),
    ],
  ])
    test(`${framework} rejects ${name}`, (t) => {
      const f = fixture(t, framework);
      mutate(f.record);
      f.save();
      assert.throws(() => readViewProof(f.root));
    });
}
test('React rejects missing installed inline citation runtime', (t) => {
  const f = fixture(t, 'react');
  const path =
    'node_modules/@threadplane/react/src/markdown/inline-citation.js';
  f.record.runtime = f.record.runtime.filter((p) => p !== path);
  delete f.record.inputs[path];
  rmSync(join(f.root, 'inputs', path));
  f.save();
  assert.throws(() => readViewProof(f.root), /inline citation runtime/);
});

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed RenderSpec ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/render/render-spec' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /render-spec/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed Citations ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/citations' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /citations/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed TextTranscript ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/text-transcript' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /text-transcript/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed Suggestions ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/suggestions' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /suggestions/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed CitationPreview ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/citation-preview' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /citation-preview/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed ChatError ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path = 'node_modules/@threadplane/react/src/chat/error' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /chat\/error/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed TypingIndicator/isTyping ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/typing-indicator' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /typing-indicator/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed ScrollBubble ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/scroll-bubble' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /scroll-bubble/);
  });

for (const [graph, extension] of [
  ['runtime', '.js'],
  ['types', '.d.ts'],
])
  test(`React rejects missing installed ChatMessage ${graph}`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/chat-message' + extension;
    if (graph === 'runtime')
      f.record.runtime = f.record.runtime.filter((p) => p !== path);
    else
      f.record.compiler.inputs = f.record.compiler.inputs.filter(
        (p) => p !== path
      );
    delete f.record.inputs[path];
    rmSync(join(f.root, 'inputs', path));
    f.save();
    assert.throws(() => readViewProof(f.root), /chat-message/);
  });

for (const extension of ['.js', '.d.ts'])
  test(`React rejects forged ChatMessage ${extension} input bytes`, (t) => {
    const f = fixture(t, 'react');
    const path =
      'node_modules/@threadplane/react/src/chat/chat-message' + extension;
    writeFileSync(join(f.root, 'inputs', path), 'forged input');
    f.save();
    assert.throws(() => readViewProof(f.root), /Complete view proof inventory must match/);
  });

for (const name of ['inline-preview', 'preview-position'])
  for (const [graph, extension] of [['runtime', '.js']])
    test(`React rejects missing installed ${name} ${graph}`, (t) => {
      const f = fixture(t, 'react');
      const path =
        'node_modules/@threadplane/react/src/markdown/' + name + extension;
      if (graph === 'runtime')
        f.record.runtime = f.record.runtime.filter((p) => p !== path);
      else
        f.record.compiler.inputs = f.record.compiler.inputs.filter(
          (p) => p !== path
        );
      delete f.record.inputs[path];
      rmSync(join(f.root, 'inputs', path));
      f.save();
      assert.throws(() => readViewProof(f.root), new RegExp(name));
    });

test('React rejects missing installed MessageList runtime', (t) => {
  const f = fixture(t, 'react');
  f.record.runtime = f.record.runtime.filter(
    (p) => !p.endsWith('chat/message-list.js')
  );
  f.save();
  assert.throws(() => readViewProof(f.root), /message-list/);
});

test('React rejects missing installed ApprovalCard runtime', (t) => {
  const f = fixture(t, 'react');
  const path = 'node_modules/@threadplane/react/src/chat/approval-card.js';
  f.record.runtime = f.record.runtime.filter((p) => p !== path);
  delete f.record.inputs[path];
  rmSync(join(f.root, 'inputs', path));
  f.save();
  assert.throws(() => readViewProof(f.root), /approval-card/);
});
test('React rejects missing installed MessageActions runtime', (t) => {
  const f = fixture(t, 'react');
  const path = 'node_modules/@threadplane/react/src/chat/message-actions.js';
  f.record.runtime = f.record.runtime.filter((p) => p !== path);
  delete f.record.inputs[path];
  rmSync(join(f.root, 'inputs', path));
  f.save();
  assert.throws(() => readViewProof(f.root), /message-actions/);
});

test('React rejects missing installed Reasoning runtime', (t) => {
  const f = fixture(t, 'react');
  const path = 'node_modules/@threadplane/react/src/chat/reasoning.js';
  f.record.runtime = f.record.runtime.filter((p) => p !== path);
  delete f.record.inputs[path];
  rmSync(join(f.root, 'inputs', path));
  f.save();
  assert.throws(() => readViewProof(f.root), /reasoning/);
});

for (const [name, mutate] of [
  [
    'wrong ngc',
    (r) => (r.compiler.angular.executable = 'node_modules/typescript/bin/tsc'),
  ],
  ['no strict templates', (r) => (r.compiler.angular.strictTemplates = false)],
  [
    'unknown virtual input',
    (r) => (r.bundler.virtualInputs['angular:other'] = {}),
  ],
  [
    'missing APF composition',
    (r) =>
      (r.runtime = r.runtime.filter(
        (p) => !p.endsWith('threadplane-angular-markdown.mjs')
      )),
  ],
])
  test('Angular rejects ' + name, (t) => {
    const f = fixture(t, 'angular');
    mutate(f.record);
    f.save();
    assert.throws(() => readViewProof(f.root));
  });

for (const graph of ['runtime', 'compiler'])
  for (const path of [
    'view-proof/view-owner.react.ts',
    'react/src/application.ts',
    'react/src/a2ui-message-content.ts',
    'react/src/a2ui-trip-catalog.ts',
    'node_modules/@threadplane/content/src/a2ui/create-surfaces' +
      (graph === 'runtime' ? '.js' : '.d.ts'),
  ])
    test(`React requires production A2UI ${graph}: ${path}`, (t) => {
      const f = fixture(t, 'react');
      if (graph === 'runtime')
        f.record.runtime = f.record.runtime.filter((p) => p !== path);
      else
        f.record.compiler.inputs = f.record.compiler.inputs.filter(
          (p) => p !== path
        );
      f.save();
      assert.throws(
        () => readViewProof(f.root),
        /composition|A2UI|create-surfaces/
      );
    });
for (const profile of [undefined, 'react-langgraph', 'angular-langgraph'])
  test(`React rejects substituted profile ${profile}`, (t) => {
    const f = fixture(t, 'react');
    f.record.profile = profile;
    f.save();
    assert.throws(() => readViewProof(f.root), /profile/);
  });
