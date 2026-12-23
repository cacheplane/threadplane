import { defineConfig } from 'vitest/config';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

// Where `/api` goes while developing: `langgraph dev` for examples/chat/python.
const langGraph = process.env.CHAT_LANGGRAPH_URL ?? 'http://127.0.0.1:2024';

export default defineConfig({
  root: import.meta.dirname,
  // The workspace libraries are read from source through tsconfig paths.
  plugins: [nxViteTsPaths()],
  esbuild: { jsx: 'automatic' },
  // The Intelligent UI guest runs in a module worker.
  worker: { format: 'es', plugins: () => [nxViteTsPaths()] },
  // Find the worker's dependencies up front. Otherwise the dev server
  // reloads the page the first time an interactive block starts QuickJS.
  optimizeDeps: {
    include: [
      'quickjs-emscripten-core',
      '@jitl/quickjs-singlefile-browser-release-sync',
      '@jitl/quickjs-wasmfile-release-sync',
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 4340,
    strictPort: true,
    proxy: {
      '/api': {
        target: langGraph,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    outDir: '../../../dist/examples/chat/react',
    emptyOutDir: true,
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
    passWithNoTests: false,
  },
});
