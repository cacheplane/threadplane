import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isEntryPoint } from '../entry-point.mjs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { assertHeadlessInputs, assertParserFreeInputs, consumerSpecifiers, packLocalArtifacts, runConsumer } from './verify-packages.mjs';
import { angularFoundationPresentationSeeds, installPresentationConsumer } from './markdown-presentation-build.mjs';
import { buildSync } from 'esbuild';
import { prepareInstalledTypes, prepareRuntimeConsumer, runRuntimeScenarios } from './runtime-consumer.mjs';

export function lockedAngularManifest(template, lock) {
  const dependencies = ['@angular/core', '@angular/common', '@angular/compiler', '@angular/platform-browser', 'rxjs', 'tslib'];
  const devDependencies = ['@angular/build', '@angular/cli', '@angular/compiler-cli', 'typescript'];
  const version = (name) => {
    const value = lock.packages?.[`node_modules/${name}`]?.version;
    if (!value) throw new Error(`Missing root lock version for ${name}`);
    return value;
  };
  const angularVersions = [...dependencies, ...devDependencies].filter((name) => name.startsWith('@angular/')).map(version);
  if (new Set(angularVersions.map((value) => value.split('.')[0])).size !== 1) throw new Error('Angular compiler/build/runtime major versions differ in root lock');
  return {
    ...template,
    dependencies: Object.fromEntries(dependencies.map((name) => [name, version(name)])),
    devDependencies: Object.fromEntries(devDependencies.map((name) => [name, version(name)])),
  };
}

export function angularBuildCommand(consumer) {
  return [join(consumer, 'node_modules/@angular/cli/bin/ng.js'), 'build', '--configuration=production', '--stats-json'];
}

/**
 * `/chat` holds the whole chat UI, beside the two plain-text views the native
 * observer uses. Those two must stay, and an app that uses only them must
 * bundle none of the rest, which the production build below proves.
 */
export function assertAngularChatExports(names) {
  for (const name of ['TextTranscriptComponent', 'ToolObservationComponent', 'ChatComponent'])
    assert.ok(names.includes(name), `Angular chat missing ${name}`);
}

/**
 * The chat UI renders A2UI inline, so the `/chat` entry reaches it in source.
 * An app that uses only the plain-text views must still ship none of it.
 */
export function assertA2uiFreeInputs(inputs) {
  if (!inputs || !Object.keys(inputs).length) throw new Error('Missing bundler inputs evidence');
  const found = Object.keys(inputs).filter((path) =>
    /(?:^|\/)node_modules\/(?:@threadplane\/a2ui|@json-render\/core)(?:\/|$)/.test(path.replaceAll('\\', '/'))
  );
  if (found.length) throw new Error(`Angular app includes A2UI or generative UI inputs: ${found.join(', ')}`);
}

/**
 * The inputs an app can load: those that put bytes into an output reachable
 * from its main entry, through static or dynamic imports. esbuild also writes
 * a chunk, with its own `entryPoint`, for each dynamic import it parses in code
 * it then drops; nothing loads those chunks, so their inputs are not shipped.
 * Exclude dynamic imports to walk just the initial JavaScript.
 */
export function shippedInputs(stats, main = /(?:^|\/)main\.ts$/, includeDynamic = true) {
  const outputs = stats?.outputs ?? {};
  const reachable = new Set();
  const visit = (path) => {
    if (reachable.has(path) || !outputs[path]) return;
    reachable.add(path);
    for (const edge of outputs[path].imports ?? [])
      if (includeDynamic || edge.kind !== 'dynamic-import') visit(edge.path);
  };
  for (const [path, output] of Object.entries(outputs))
    if (main.test(output.entryPoint ?? '')) visit(path);
  if (!reachable.size) throw new Error('Missing main entry in bundler outputs');
  const shipped = {};
  for (const path of reachable)
    for (const [input, info] of Object.entries(outputs[path].inputs ?? {}))
      if (info.bytesInOutput > 0) shipped[input] = info;
  return shipped;
}

/** Check the linked app, since a source-level defer block alone cannot prove code splitting. */
export function assertDeferredA2ui(stats) {
  const paths = (inputs) => Object.keys(inputs).map(path => path.replaceAll('\\', '/'));
  const initial = paths(shippedInputs(stats, undefined, false));
  const all = paths(shippedInputs(stats));
  const engine = /@threadplane\/a2ui\/.*engine\.generated\.js$/;
  assert.ok(all.some(path => engine.test(path)), 'Missing reachable A2UI engine');
  const eager = initial.filter(path => engine.test(path) ||
    path.includes('/zod/') || path.endsWith('threadplane-angular-a2ui.mjs'));
  assert.equal(eager.length, 0, `Eager A2UI dependencies: ${eager.slice(0, 4).join(', ')}`);
  assert.ok(!all.some(path => path.endsWith('threadplane-angular-a2ui-foundation.mjs') ||
    path.includes('@threadplane/a2ui/src/foundation/')), 'Basic chat loaded Foundation');
}

export function assertDeferredChatFeatures(stats) {
  const paths = (inputs) => Object.keys(inputs).map(path => path.replaceAll('\\', '/'));
  const initial = paths(shippedInputs(stats, undefined, false));
  const all = paths(shippedInputs(stats));
  const inspectors = 'threadplane-angular-chat-debug-inspectors.mjs';
  const inspectorsEntry = /threadplane-angular-chat-debug-inspectors\.mjs$/;
  assert.ok(all.some(path => path.endsWith(inspectors)), 'Missing reachable Devtools inspectors');
  assert.ok(all.some(path => path.includes('@json-render/core/')), 'Missing reachable json-render runtime');
  const eager = initial.filter(path => path.endsWith(inspectors) ||
    path.includes('@json-render/core/') || path.includes('/zod/'));
  assert.equal(eager.length, 0, `Eager Chat dependencies: ${eager.slice(0, 4).join(', ')}`);
  // Opening Devtools must not load A2UI. An app that also renders A2UI holds the
  // engine in a shared chunk, so follow the chunks the inspectors import too.
  const engine = paths(shippedInputs(stats, inspectorsEntry, false))
    .filter(path => path.includes('@threadplane/a2ui/') || path.endsWith('/engine.generated.js'));
  assert.equal(engine.length, 0, `Devtools inspectors load the A2UI engine: ${engine.slice(0, 4).join(', ')}`);
}

/**
 * The code that finds, tracks and hosts interactive blocks in an authorized
 * answer loads the first time a chat with a renderer shows an answer that
 * has a code block: content's fence scanner, block locator, parts tracker
 * and Copy prose, and chat's row logic and block host. A stock chat can
 * reach all of it, and none of it is in its initial JavaScript.
 */
export function assertDeferredMessageParts(stats) {
  const paths = (inputs) => Object.keys(inputs).map(path => path.replaceAll('\\', '/'));
  const deferred = /@threadplane\/(?:content\/src\/messages\/(?:create-message-parts|interactive|message-prose)\.js|angular\/fesm2022\/threadplane-angular-chat-intelligent-ui\.mjs)$/;
  const all = paths(shippedInputs(stats));
  for (const needed of ['@threadplane/content/src/messages/create-message-parts.js', 'threadplane-angular-chat-intelligent-ui.mjs'])
    assert.ok(all.some(path => path.endsWith(needed)), `Missing reachable interactive block code: ${needed}`);
  const eager = paths(shippedInputs(stats, undefined, false)).filter(path => deferred.test(path));
  assert.equal(eager.length, 0, `Eager interactive block code: ${eager.join(', ')}`);
}

export function assertAngularMarkdownExports(names) {
  assert.ok(names.includes('MarkdownComponent'), 'Angular Markdown missing MarkdownComponent');
  assert.deepEqual([...names].sort(), ['MarkdownComponent'], 'Angular Markdown has unexpected exports');
}

/** Real Angular template checking against the installed secondary declarations. */
function verifyRejectedTranscriptTemplates(consumer) {
  writeFileSync(join(consumer, 'transcript-negative.ts'), `
import { Component } from '@angular/core';
import { TextTranscriptComponent, ToolObservationComponent } from '@threadplane/angular/chat';
@Component({ selector: 'negative-transcript', standalone: true, imports: [TextTranscriptComponent, ToolObservationComponent], template: \`
  <threadplane-text-transcript [messages]="missingId" />
  <threadplane-text-transcript [messages]="missingContent" />
  <threadplane-text-transcript [messages]="objectContent" />
  <threadplane-tool-observation argumentsText="{}" />
  <threadplane-tool-observation name="weather" />
  <threadplane-tool-observation name="weather" [argumentsText]="objectArgs" />
  <threadplane-tool-observation name="weather" argumentsText="{}" [resultText]="123" />
  <threadplane-tool-observation name="weather" argumentsText="{}" [execute]="execute" [status]="'running'" [session]="objectArgs" />
\` })
export class NegativeTranscript {
  readonly objectArgs = { city: 'Paris' };
  readonly execute = () => undefined;
  readonly missingId = [{ role: 'user', content: 'Hello' }] as const;
  readonly missingContent = [{ id: 'a', role: 'user' }] as const;
  readonly objectContent = [{ id: 'a', role: 'user', content: { text: 'Hello' } }] as const;
}
`);
  writeFileSync(join(consumer, 'tsconfig.negative.json'), JSON.stringify({ extends: './tsconfig.json', compilerOptions: { noEmit: true, skipLibCheck: false }, angularCompilerOptions: { strictTemplates: true }, files: ['transcript-negative.ts'], include: [] }));
  try {
    let diagnostics = '';
    try {
      execFileSync(process.execPath, [join(consumer, 'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js'), '-p', 'tsconfig.negative.json'], { cwd: consumer, encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      diagnostics = String(error.stdout ?? '') + String(error.stderr ?? '');
    }
    assert.match(diagnostics, /Property 'id' is missing/);
    assert.match(diagnostics, /Property 'content' is missing/);
    assert.match(diagnostics, /not assignable to type 'string'/);
    assert.match(diagnostics, /Required input 'name'/);
    assert.match(diagnostics, /Required input 'argumentsText'/);
    assert.match(diagnostics, /Type '\{ city: string; \}' is not assignable to type 'string'/);
    assert.match(diagnostics, /Type 'number' is not assignable to type 'string'/);
    for (const input of ['execute', 'status', 'session'])
      assert.match(diagnostics, new RegExp(`Can't bind to '${input}'`));
    assert.doesNotMatch(diagnostics, /Cannot find module|Could not resolve/);
    console.log('Installed Angular strict templates rejected malformed transcript rows and missing, structured, numeric or command tool inputs.');
  } finally {
    rmSync(join(consumer, 'transcript-negative.ts'));
    rmSync(join(consumer, 'tsconfig.negative.json'));
  }
}

export async function verifyAngularPackage(root = process.cwd()) {
  root = resolve(root);
  const temporary = mkdtempSync(join(tmpdir(), 'threadplane-angular-consumer-'));
  try {
    const tarballs = packLocalArtifacts(root, temporary, ['angular']);
    const consumer = join(temporary, 'consumer');
    cpSync(join(root, 'fixtures/react-parity/consumers/angular'), consumer, { recursive: true });
    const template = JSON.parse(readFileSync(join(consumer, 'package.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
    const manifest = lockedAngularManifest(template, lock);
    console.log(`Angular consumer toolchain: ${JSON.stringify({ ...manifest.dependencies, ...manifest.devDependencies })}`);
    installPresentationConsumer(consumer, lock, tarballs, { seeds: angularFoundationPresentationSeeds, profile: 'angular-foundation' });
    const rootProbe = buildSync({ absWorkingDir: consumer, stdin: { contents: "import * as angular from '@threadplane/angular'; console.log(angular);", resolveDir: consumer }, bundle: true, platform: 'browser', format: 'esm', write: false, metafile: true });
    assertHeadlessInputs(rootProbe.metafile.inputs);
    const installed = JSON.parse(readFileSync(join(consumer, 'node_modules/@threadplane/angular/package.json'), 'utf8'));
    const specifiers = consumerSpecifiers(installed);
    const chatProbe = buildSync({
      absWorkingDir: consumer,
      stdin: {
        contents: "export * from '@threadplane/angular/chat';",
        resolveDir: consumer,
      },
      bundle: true,
      platform: 'browser',
      format: 'esm',
      write: false,
      metafile: true,
      // Only the entry's export names matter here; its dependencies stay out.
      external: [
        ...Object.keys(installed.dependencies ?? {}),
        ...Object.keys(installed.peerDependencies ?? {}),
      ].flatMap((name) => [name, `${name}/*`]),
    });
    assertAngularChatExports(
      Object.values(chatProbe.metafile.outputs)[0].exports
    );
    const markdownProbe = buildSync({
      absWorkingDir: consumer,
      stdin: { contents: "export * from '@threadplane/angular/markdown';", resolveDir: consumer },
      bundle: true,
      platform: 'browser',
      format: 'esm',
      write: false,
      metafile: true,
      external: ['@angular/core', '@angular/common'],
    });
    assertAngularMarkdownExports(Object.values(markdownProbe.metafile.outputs)[0].exports);
    prepareInstalledTypes(root, consumer, 'angular');
    runConsumer(process.execPath, ['compile-chat.mjs'], consumer);
    verifyRejectedTranscriptTemplates(consumer);
    const contracts = join(consumer, 'installed-types.ts');
    writeFileSync(contracts, readFileSync(contracts, 'utf8') + '\n' + specifiers.map((specifier, index) => `import type * as entry${index} from ${JSON.stringify(specifier)};\nexport type Entry${index} = typeof entry${index};`).join('\n'));
    await prepareRuntimeConsumer(root, consumer, 'angular');
    runConsumer(process.execPath, [join(consumer, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.contracts.json'], consumer);
    console.log(runConsumer(process.execPath, angularBuildCommand(consumer), consumer));
    const stats = JSON.parse(readFileSync(join(consumer, 'dist/consumer/stats.json'), 'utf8'));
    const shipped = shippedInputs(stats);
    assertParserFreeInputs(shipped);
    assertA2uiFreeInputs(shipped);
    if (!Object.keys(stats.inputs).some((path) => path.includes('node_modules/@threadplane/angular/'))) throw new Error('Angular stats did not include the installed APF artifact');
    if (!Object.keys(stats.inputs).some((path) => path.includes('node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat.mjs'))) throw new Error('Angular app did not include the installed chat component');
    console.log(`Angular runtime consumer bundle (app, binding and staged SDK): ${Object.keys(stats.inputs).length} inputs, no content parsers. Threadplane inputs: ${Object.keys(stats.inputs).filter((path) => path.includes('node_modules/@threadplane/')).join(', ')}.`);
    await runRuntimeScenarios(join(consumer, 'dist/consumer/browser'), 'Angular');
    // Exercise the public imports an app uses to configure all three optional features.
    writeFileSync(join(consumer, 'src/main.ts'), `
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent, injectRenderHost, signalStateStore, views } from '@threadplane/angular/chat';
import { a2uiRenderer, a2uiRendererCapabilities } from '@threadplane/angular/chat/a2ui';
import { ChatDebugComponent } from '@threadplane/angular/chat/debug';
import { provideFakeAgent } from '@threadplane/angular/testing';

@Component({ template: 'Example' })
class Example { readonly host = injectRenderHost(); }

@Component({
  selector: 'app-root',
  imports: [ChatComponent, ChatDebugComponent],
  template: '<chat [agent]="agent" [a2ui]="renderer" [views]="views" [store]="store" /><chat-debug [agent]="agent" />',
})
class App {
  readonly agent = injectAgent();
  readonly renderer = a2uiRenderer();
  readonly views = views({ Example });
  readonly store = signalStateStore({});
}
console.log(a2uiRendererCapabilities());
bootstrapApplication(App, { providers: [provideFakeAgent({ tokens: ['Hello'] })] });
`);
    console.log(runConsumer(process.execPath, angularBuildCommand(consumer), consumer));
    const configured = JSON.parse(readFileSync(join(consumer, 'dist/consumer/stats.json'), 'utf8'));
    assertDeferredChatFeatures(configured);
    assertDeferredA2ui(configured);
    assertDeferredMessageParts(configured);
    console.log(`Verified ${specifiers.length} Angular APF exports through CLI compilation/linking with skipLibCheck:false, precise heterogeneous tool contracts, and a production-built installed Angular consumer.`);
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}

if (isEntryPoint(import.meta.url)) await verifyAngularPackage();
