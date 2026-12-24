// Verify the development-only devtools hook is absent from production bundles.
//
// Bundles a consumer of the built packages the way an application build does —
// the Angular provider and its devtools hooks, the backend packages' session
// factories and the chat package's render report, with Angular's production constant
// `ngDevMode = false` — and asserts that nothing of the
// hook survives: not its report event, not the scripted-run arm/disarm/ack
// events, not the render report (chat's reporter and render's element
// tracker), not its opt-out flag, not the A2UI message findings. The same bundle with
// `ngDevMode` left to the runtime must contain them all, so the check cannot pass by
// bundling the wrong thing. Run after building angular, langgraph and ag-ui.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, transform } from 'esbuild';

const dist = (path) => resolve('dist/libs', path);
const local = {
  '@threadplane/angular/render': dist('angular/fesm2022/threadplane-angular-render.mjs'),
  '@threadplane/angular/render/registry': dist('angular/fesm2022/threadplane-angular-render-registry.mjs'),
  '@threadplane/angular/render/deferred': dist('angular/fesm2022/threadplane-angular-render-deferred.mjs'),
  '@threadplane/angular/chat': dist('angular/fesm2022/threadplane-angular-chat.mjs'),
  '@threadplane/angular/a2ui': dist('angular/fesm2022/threadplane-angular-a2ui.mjs'),
  '@threadplane/angular': dist('angular/fesm2022/threadplane-angular.mjs'),
  // The backend packages are framework-neutral ES modules, not APF bundles.
  '@threadplane/langgraph': dist('langgraph/src/public-api.js'),
  '@threadplane/ag-ui': dist('ag-ui/src/public-api.js'),
};
for (const file of Object.values(local)) {
  assert(existsSync(file), `${file} is missing; build angular, langgraph and ag-ui first`);
}

const entry = `
  export {
    provideAgent,
    injectAgent,
    ɵcreateDevelopmentTools,
    ɵcreateDevtoolsEmitter,
    ɵdevtoolsScriptedRuns,
  } from '@threadplane/angular';
  export { createSession as createLangGraphSession } from '@threadplane/langgraph';
  export { createSession as createAgUiSession, FakeAgent } from '@threadplane/ag-ui';
  export {
    ɵcreateRenderDevtoolsReporter,
    ɵprovideRenderDevtools,
    ChatGenerativeUiComponent,
  } from '@threadplane/angular/chat';
  export { A2uiSurfaceComponent, A2uiMessageSurfacesComponent } from '@threadplane/angular/a2ui';
  export { RenderSpecComponent, RenderElementComponent } from '@threadplane/angular/render';
`;

/** The Threadplane packages come from dist; every other import stays external, as a CDN would leave it. */
const resolveThreadplane = {
  name: 'threadplane-dist',
  setup(builder) {
    builder.onResolve({ filter: /^@threadplane\/(render|chat|angular|langgraph|ag-ui)$/ }, (args) => ({ path: local[args.path] }));
    builder.onResolve({ filter: /^[@#a-z]/ }, (args) =>
      local[args.path] ? undefined : { path: args.path, external: true });
  },
};

async function bundle(define) {
  const result = await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    minify: true,
    define,
    plugins: [resolveThreadplane],
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
}

// `threadplane:devtools` alone would also match the scripted-run events; they
// are listed so a failure names the one that survived.
const markers = [
  'threadplane:devtools',
  'threadplane:devtools:arm',
  'threadplane:devtools:disarm',
  'threadplane:devtools:ack',
  // The window key of the page's one store of scripted runs.
  'threadplane:devtools:scripted-runs:v1',
  // The render report: chat's reporter builds `{ v: 1, kind: 'render', … }`;
  // render's element tracker ranks states in `{ …, unresolved: 1, … }`.
  'kind:"render"',
  'unresolved:1',
  '__THREADPLANE_DEVTOOLS_DISABLED__',
  // The scripted-run limits, a module constant nothing in production reads.
  'itemsPerRun',
  // The console lines that say why an A2UI message was not drawn.
  'A2UI message not drawn',
];

const development = await bundle({});
for (const marker of markers) {
  assert(development.includes(marker), `positive control: the development bundle lacks ${marker}`);
}

const production = await bundle({ ngDevMode: 'false' });
for (const marker of markers) {
  assert(!production.includes(marker), `the production bundle still contains ${marker}`);
}
assert(
  production.length < development.length,
  'the production bundle is not smaller than the development bundle',
);

// Chat and render use telemetry's development runtime only. The `/browser`
// entry point also holds the opt-in PostHog service, whose lazy `posthog-js`
// import an application's development server must resolve, so they must never
// import it.
// Likewise KaTeX: the application passes its own loader to provideChatMath(),
// so chat never imports `katex` and serves without it installed.
for (const name of ['chat', 'render']) {
  const source = readFileSync(local['@threadplane/angular/' + name], 'utf8');
  // Comments may name the packages in examples; only code counts.
  const { code } = await transform(source, { loader: 'js', format: 'esm', minifyWhitespace: true, legalComments: 'none' });
  assert.match(code, /from"@threadplane\/telemetry\/browser\/development"/, `${name} positive control: no development runtime import`);
  assert.doesNotMatch(code, /from"@threadplane\/telemetry\/browser"/, `${name} imports @threadplane/telemetry/browser, which brings posthog-js`);
  assert.doesNotMatch(code, /posthog/i, `${name} references posthog`);
  assert.doesNotMatch(code, /(?:import\(|from)\s*"katex/, `${name} imports katex itself`);
  if (name === 'chat') {
    // Chat renders json-render specs in @defer blocks: the renderer, and
    // json-render with it, load only when a spec first renders. Its eager
    // imports come from the json-render-free registry entry point.
    assert.match(code, /import\("@threadplane\/angular\/render\/deferred"\)/, 'chat positive control: no deferred renderer import');
    assert.doesNotMatch(code, /from"@threadplane\/angular\/render(?:\/deferred)?"/, 'chat imports the renderer eagerly, which brings json-render into every chat app');
    assert.doesNotMatch(code, /@json-render\/core/, 'chat imports @json-render/core');
    // The thread list, the model picker and citations load on demand too: chat
    // imports their entry points only in @defer blocks. An eager import of any
    // of them, a re-export included, would put that entry point back in every
    // chat app's initial load.
    for (const entry of ['threads', 'citations', 'select', 'overlay']) {
      assert.doesNotMatch(code, new RegExp(`from"@threadplane/angular/chat/${entry}"`), `chat imports @threadplane/angular/chat/${entry} eagerly`);
      if (entry !== 'overlay')
        assert.match(code, new RegExp(`import\\("@threadplane/angular/chat/${entry}"\\)`), `chat positive control: no deferred import of @threadplane/angular/chat/${entry}`);
    }
  }
}

// No entry point a chat app loads up front imports zod. Client tool schemas
// describe themselves as JSON Schema, so chat needs no converter. Backends and
// json-render use zod's whole API from chunks that load later; one static zod
// import here makes those shared modules, locales included, part of every chat
// app's initial load (about 450 kB with zod 4).
for (const entry of ['angular', 'angular-chat', 'angular-chat-shared', 'angular-render-registry', 'angular-markdown']) {
  const source = readFileSync(dist(`angular/fesm2022/threadplane-${entry}.mjs`), 'utf8');
  const { code } = await transform(source, { loader: 'js', format: 'esm', minifyWhitespace: true, legalComments: 'none' });
  assert.match(code, /export\{/, `${entry} positive control: no exports`);
  assert.doesNotMatch(code, /(?:import\(|from|import)\s*"zod(?:\/[^"]*)?"/, `${entry} imports zod, which then loads with every chat app`);
}

// The entry points chat loads on demand share @threadplane/angular/chat/shared
// with chat. A deferred import keeps every export of its target, so whatever the
// shared entry reaches loads with every chat app, through a chunk the startup
// code imports. It must not reach telemetry: chat registers the development
// collector itself.
{
  const source = readFileSync(dist('angular/fesm2022/threadplane-angular-chat-shared.mjs'), 'utf8');
  const { code } = await transform(source, { loader: 'js', format: 'esm', minifyWhitespace: true, legalComments: 'none' });
  assert.match(code, /export\{/, 'chat/shared positive control: no exports');
  assert.doesNotMatch(code, /@threadplane\/telemetry/, 'chat/shared imports telemetry, which then loads with every chat app');
}

// Chat defers its renderer through @threadplane/angular/render/deferred. A
// deferred import keeps every export of its target, so that entry point must
// expose only the telemetry-free renderer and its binding pipe. Adding
// RenderSpecComponent with its telemetry bridge, would put telemetry's runtime
// in the startup chunk of every application that uses chat, spec or no spec.
{
  const { metafile } = await build({
    entryPoints: [local['@threadplane/angular/render/deferred']],
    bundle: true,
    write: false,
    outdir: 'deferred',
    format: 'esm',
    metafile: true,
    external: ['*'],
    logLevel: 'silent',
  });
  const [output] = Object.values(metafile.outputs);
  assert.deepEqual(
    output.exports,
    ['\u0275NormalizeJsonRenderSpecPipe', '\u0275RenderSpecCore'],
    'render/deferred must expose only the telemetry-free renderer and binding pipe',
  );
  assert.deepEqual(
    new Set(output.imports.map((entry) => entry.path)),
    new Set(['@angular/core', '@threadplane/angular/render']),
    'render/deferred must import only Angular core and the renderer',
  );
}

// Chat loads @threadplane/angular/chat/intelligent-ui the first time a chat
// that has an [intelligentUi] renderer shows an answer with a code block. A
// bundler writes that entry point's chunk for every application that can
// reach chat, and puts whatever the chunk imports in that application's first
// download, even where nothing loads the chunk. So the entry point imports
// Angular and nothing else: chat hands it the Markdown parser, the parts
// tracker and the classifier.
{
  const { metafile } = await build({
    entryPoints: [dist('angular/fesm2022/threadplane-angular-chat-intelligent-ui.mjs')],
    bundle: true,
    write: false,
    outdir: 'intelligent-ui',
    format: 'esm',
    metafile: true,
    external: ['*'],
    logLevel: 'silent',
  });
  const [output] = Object.values(metafile.outputs);
  assert.deepEqual(
    output.exports,
    ['\u0275intelligentUiRow'],
    'chat/intelligent-ui must expose only the row function',
  );
  assert.deepEqual(
    new Set(output.imports.map((entry) => entry.path)),
    new Set(['@angular/core']),
    'chat/intelligent-ui must import only Angular core',
  );
}

console.log(
  `Devtools bundle verification passed: production strips the hook (${development.length - production.length} bytes smaller); development keeps it.`,
);
