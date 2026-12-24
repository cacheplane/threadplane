import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as angularVerifier from './verify-angular-package.mjs';

test('Angular Markdown runtime exports exactly MarkdownComponent', () => {
  assert.equal(typeof angularVerifier.assertAngularMarkdownExports, 'function');
  assert.throws(() => angularVerifier.assertAngularMarkdownExports([]), /MarkdownComponent/);
  assert.doesNotThrow(() => angularVerifier.assertAngularMarkdownExports(['MarkdownComponent']));
  assert.throws(() => angularVerifier.assertAngularMarkdownExports(['MarkdownComponent', 'createMarkdown']), /unexpected/);
});

const versions = { '@angular/core': '21.1.6', '@angular/common': '21.1.6', '@angular/compiler': '21.1.6', '@angular/platform-browser': '21.1.6', '@angular/compiler-cli': '21.1.6', '@angular/cli': '21.1.5', '@angular/build': '21.1.5', typescript: '5.9.3', rxjs: '7.8.2', tslib: '2.8.1' };
const lock = () => ({ packages: Object.fromEntries(Object.entries(versions).map(([name, version]) => [`node_modules/${name}`, { version }])) });
test('Angular chat keeps the two presentation components beside the chat UI', () => {
  assert.throws(
    () => angularVerifier.assertAngularChatExports(['TextTranscriptComponent', 'ChatComponent']),
    /ToolObservationComponent/
  );
  assert.throws(
    () => angularVerifier.assertAngularChatExports(['TextTranscriptComponent', 'ToolObservationComponent']),
    /ChatComponent/
  );
  assert.doesNotThrow(() =>
    angularVerifier.assertAngularChatExports([
      'TextTranscriptComponent',
      'ToolObservationComponent',
      'ChatComponent',
      'mockAgent',
    ])
  );
});
test('an Angular app using only the plain-text views ships no A2UI', () => {
  assert.doesNotThrow(() => angularVerifier.assertA2uiFreeInputs({ 'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat.mjs': {} }));
  for (const path of ['node_modules/@threadplane/a2ui/index.js', 'node_modules/@json-render/core/dist/index.mjs'])
    assert.throws(() => angularVerifier.assertA2uiFreeInputs({ [path]: {} }), /A2UI/);
  assert.throws(() => angularVerifier.assertA2uiFreeInputs({}), /inputs/);
});
test('shipped inputs follow the entry through static and dynamic imports and skip dropped code', () => {
  const stats = { outputs: {
    'main.js': { entryPoint: 'src/main.ts', imports: [{ path: 'route.js', kind: 'dynamic-import' }], inputs: { 'src/main.ts': { bytesInOutput: 10 } } },
    'route.js': { imports: [{ path: 'shared.js', kind: 'import-statement' }], inputs: { 'node_modules/marked/lib/marked.esm.js': { bytesInOutput: 5 }, 'node_modules/@json-render/core/dist/index.mjs': { bytesInOutput: 0 } } },
    'shared.js': { imports: [], inputs: { 'node_modules/@angular/core/fesm2022/core.mjs': { bytesInOutput: 3 } } },
    // A chunk for a dynamic import in dropped code: an entry point nothing loads.
    'orphan.js': { entryPoint: 'node_modules/katex/dist/katex.mjs', imports: [], inputs: { 'node_modules/katex/dist/katex.mjs': { bytesInOutput: 99 } } },
  } };
  assert.deepEqual(Object.keys(angularVerifier.shippedInputs(stats)).sort(), [
    'node_modules/@angular/core/fesm2022/core.mjs',
    'node_modules/marked/lib/marked.esm.js',
    'src/main.ts',
  ]);
  assert.throws(() => angularVerifier.shippedInputs({ outputs: { 'orphan.js': stats.outputs['orphan.js'] } }), /main entry/);
});
test('A2UI must be reachable on demand and absent from every startup chunk', () => {
  const engine = 'node_modules/@threadplane/a2ui/src/v1/engine.generated.js';
  const outputs = {
    'main.js': { entryPoint: 'src/main.ts', imports: [
      { path: 'shared.js', kind: 'import-statement' },
      { path: 'form.js', kind: 'dynamic-import' },
    ] },
    'shared.js': { inputs: {} },
    'form.js': { inputs: { [engine]: { bytesInOutput: 10 } } },
  };
  angularVerifier.assertDeferredA2ui({ outputs });
  outputs['shared.js'].inputs['node_modules/zod/index.js'] = { bytesInOutput: 1 };
  assert.throws(() => angularVerifier.assertDeferredA2ui({ outputs }), /Eager A2UI/);
  outputs['shared.js'].inputs = {};
  outputs['main.js'].imports[1].kind = 'import-statement';
  assert.throws(() => angularVerifier.assertDeferredA2ui({ outputs }), /Eager A2UI/);
  outputs['main.js'].imports.pop();
  assert.throws(() => angularVerifier.assertDeferredA2ui({ outputs }), /Missing reachable/);
});
test('Angular consumer pins runtime and tool versions from the root lock, not smoke lanes', () => {
  assert.equal(typeof angularVerifier.lockedAngularManifest, 'function');
  const result = angularVerifier.lockedAngularManifest({ private: true }, lock());
  assert.equal(result.dependencies['@angular/core'], '21.1.6');
  assert.equal(result.dependencies['@angular/compiler'], '21.1.6');
  assert.equal(result.devDependencies['@angular/compiler-cli'], '21.1.6');
  assert.equal(result.devDependencies['@angular/cli'], '21.1.5');
  assert.equal(result.devDependencies['@angular/build'], '21.1.5');
  assert.equal(result.devDependencies.typescript, '5.9.3');
});
test('Angular consumer refuses missing or mixed-major toolchain entries', () => {
  assert.equal(typeof angularVerifier.lockedAngularManifest, 'function');
  const missing = lock();
  delete missing.packages['node_modules/@angular/cli'];
  assert.throws(() => angularVerifier.lockedAngularManifest({}, missing), /lock/);
  const mixed = lock();
  mixed.packages['node_modules/@angular/build'].version = '22.0.0';
  assert.throws(() => angularVerifier.lockedAngularManifest({}, mixed), /major/);
});
test('configured Chat keeps inspectors and json-render reachable only through lazy chunks', () => {
  const stats = { outputs: {
    'main.js': { entryPoint: 'src/main.ts', imports: [{ path: 'optional.js', kind: 'dynamic-import' }], inputs: {} },
    'optional.js': { entryPoint: 'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat-debug-inspectors.mjs', inputs: {
      'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat-debug-inspectors.mjs': { bytesInOutput: 20 },
      'node_modules/@json-render/core/dist/index.mjs': { bytesInOutput: 5 },
    } },
  } };
  angularVerifier.assertDeferredChatFeatures(stats);
  for (const input of [...Object.keys(stats.outputs['optional.js'].inputs), 'node_modules/zod/v4/core/index.js']) {
    stats.outputs['main.js'].inputs = { [input]: { bytesInOutput: 1 } };
    assert.throws(() => angularVerifier.assertDeferredChatFeatures(stats), /Eager/);
  }
  stats.outputs['main.js'].inputs = {};
  stats.outputs['main.js'].imports = [];
  assert.throws(() => angularVerifier.assertDeferredChatFeatures(stats), /Missing/);
});
test('Devtools inspectors never load the A2UI engine, directly or through a shared chunk', () => {
  const inspectors = 'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat-debug-inspectors.mjs';
  const outputs = {
    'main.js': { entryPoint: 'src/main.ts', imports: [
      { path: 'inspectors.js', kind: 'dynamic-import' },
      { path: 'form.js', kind: 'dynamic-import' },
    ], inputs: {} },
    'inspectors.js': { entryPoint: inspectors, imports: [], inputs: { [inspectors]: { bytesInOutput: 20 } } },
    'form.js': { imports: [{ path: 'shared.js', kind: 'import-statement' }], inputs: { 'node_modules/@json-render/core/dist/index.mjs': { bytesInOutput: 5 } } },
    'shared.js': { inputs: { 'node_modules/@threadplane/a2ui/src/v1/engine.generated.js': { bytesInOutput: 10 } } },
  };
  angularVerifier.assertDeferredChatFeatures({ outputs });
  outputs['inspectors.js'].imports.push({ path: 'shared.js', kind: 'import-statement' });
  assert.throws(() => angularVerifier.assertDeferredChatFeatures({ outputs }), /Devtools inspectors load the A2UI engine: .*engine\.generated\.js/);
  outputs['inspectors.js'].imports = [];
  outputs['inspectors.js'].inputs['node_modules/@threadplane/a2ui/src/index.js'] = { bytesInOutput: 1 };
  assert.throws(() => angularVerifier.assertDeferredChatFeatures({ outputs }), /Devtools inspectors load the A2UI engine/);
});
test('configured Chat keeps the interactive block code reachable only through lazy chunks', () => {
  const content = 'node_modules/@threadplane/content/src/messages/';
  const stats = { outputs: {
    'main.js': { entryPoint: 'src/main.ts', imports: [{ path: 'parts.js', kind: 'dynamic-import' }], inputs: {
      [`${content}interactive-policy.js`]: { bytesInOutput: 3 },
      [`${content}load-message-parts.js`]: { bytesInOutput: 3 },
    } },
    'parts.js': { inputs: {
      [`${content}create-message-parts.js`]: { bytesInOutput: 20 },
      [`${content}interactive.js`]: { bytesInOutput: 20 },
      [`${content}message-prose.js`]: { bytesInOutput: 5 },
      'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat-intelligent-ui.mjs': { bytesInOutput: 9 },
    } },
  } };
  angularVerifier.assertDeferredMessageParts(stats);
  for (const input of Object.keys(stats.outputs['parts.js'].inputs)) {
    stats.outputs['main.js'].inputs[input] = { bytesInOutput: 1 };
    assert.throws(() => angularVerifier.assertDeferredMessageParts(stats), /Eager interactive block code/);
    delete stats.outputs['main.js'].inputs[input];
  }
  stats.outputs['main.js'].imports[0].kind = 'import-statement';
  assert.throws(() => angularVerifier.assertDeferredMessageParts(stats), /Eager interactive block code/);
  stats.outputs['main.js'].imports = [];
  assert.throws(() => angularVerifier.assertDeferredMessageParts(stats), /Missing reachable/);
});
test('Angular consumer uses installed CLI build with actual bundle stats, never raw Node APF execution', () => {
  assert.equal(typeof angularVerifier.angularBuildCommand, 'function');
  assert.deepEqual(angularVerifier.angularBuildCommand('/tmp/consumer'), ['/tmp/consumer/node_modules/@angular/cli/bin/ng.js', 'build', '--configuration=production', '--stats-json']);
});
test('Angular fixture uses strict declarations and an application builder', () => {
  const base = 'fixtures/react-parity/consumers/angular/';
  const config = JSON.parse(readFileSync(`${base}tsconfig.json`, 'utf8'));
  assert.equal(config.compilerOptions.skipLibCheck, false);
  assert.equal(config.angularCompilerOptions.strictTemplates, true);
  const workspace = JSON.parse(readFileSync(`${base}angular.json`, 'utf8'));
  const build = workspace.projects.consumer.architect.build;
  assert.equal(build.builder, '@angular/build:application');
  // 503 kB since <chat> classifies with content's shared classifier and has the
  // [intelligentUi] slot: 502.71 kB measured, 498.58 kB before.
  assert.deepEqual(build.configurations.production.budgets, [{ type: 'initial', maximumError: '503kB' }]);
});
