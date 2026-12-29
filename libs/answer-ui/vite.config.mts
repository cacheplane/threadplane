import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCompiler } from './src/compiler';
import type { Program } from './src/protocol';
import { createEndpoint } from './server/endpoint';
import { generate, model } from './server/openai';
import { reviewAnswer } from './server/review';

// Compile the recording on the Node side. The browser receives only the
// revisions and the original lines for the read-only source inspector.
function record(name: 'recipe' | 'retreat' | 'studio') {
  const source = readFileSync(
    resolve(import.meta.dirname, 'demo/' + name + '.txt'),
    'utf8'
  );
  const programs: Program[] = [];
  const offsets: number[] = [];
  const compiler = createCompiler(
    (p, end) => {
      programs.push(p);
      offsets.push(end);
    },
    name === 'recipe' ? 'recording' : 'live'
  );
  for (let i = 0; i < source.length; i += 7)
    compiler.push(source.slice(i, i + 7));
  compiler.finish();
  return { source, programs, offsets };
}

export default defineConfig({
  root: import.meta.dirname,
  // Keep Vite's TypeScript and JSX pass active for the other demo entries.
  esbuild: { jsx: 'automatic' },
  define: {
    __RECORDINGS__: JSON.stringify({
      recipe: record('recipe'),
      retreat: record('retreat'),
      studio: record('studio'),
    }),
    __MODEL__: JSON.stringify(model),
  },
  plugins: [
    // Compile the demo template ahead of time so the static preview works
    // under the same script policy as a consumer application.
    angular({
      tsconfig: resolve(import.meta.dirname, 'tsconfig.demo.json'),
      jit: false,
      transformFilter: (_, id) => id.endsWith('/demo/answer-ui-view.ts') || id.endsWith('/src/view/angular.ts'),
    }),
    {
      name: 'answer-ui-local',
      configureServer(server) {
        const env = resolve(import.meta.dirname, '../../.env');
        const endpoint = createEndpoint(
          (prompt, signal, hooks, jsx) =>
            generate(prompt, signal, env, hooks, jsx),
          (request, signal) => reviewAnswer(request, signal, env)
        );
        server.middlewares.use('/api/answer-ui', (req, res) => {
          endpoint(req, res);
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@threadplane/core/testing': resolve(
        import.meta.dirname,
        '../core/src/testing/index.ts'
      ),
    },
  },
  worker: { format: 'es' },
  // Discover dynamic worker dependencies before the first paid stream.
  // Otherwise Vite can reload the page when QuickJS first starts.
  optimizeDeps: {
    include: [
      'quickjs-emscripten-core',
      'effect/reactivity',
      '@jitl/quickjs-singlefile-browser-release-sync',
      '@jitl/quickjs-wasmfile-release-sync',
    ],
  },
  build: {
    outDir: '../../dist/playground/answer-ui',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        devtools: resolve(import.meta.dirname, 'devtools.html'),
        recordings: resolve(import.meta.dirname, 'recordings.html'),
        hooks: resolve(import.meta.dirname, 'hooks.html'),
        workers: resolve(import.meta.dirname, 'workers.html'),
        effects: resolve(import.meta.dirname, 'effects.html'),
        gallery: resolve(import.meta.dirname, 'gallery.html'),
      },
    },
  },
});
