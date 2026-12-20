import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import proxy from '../angular/proxy.conf.mjs';

const root = import.meta.dirname;
const repo = resolve(root, '../../..');

export default defineConfig({
  root,
  plugins: [nxViteTsPaths()],
  esbuild: { jsx: 'automatic' },
  css: { postcss: { plugins: [] } },
  resolve: {
    alias: {
      '@threadplane/react/chat/styles.css': resolve(
        repo,
        'libs/react/src/chat/styles.css'
      ),
    },
  },
  server: { proxy, port: 4303, strictPort: true },
  build: {
    outDir: resolve(repo, 'dist/examples/ag-ui/react'),
    emptyOutDir: true,
  },
});
