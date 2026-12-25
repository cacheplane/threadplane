import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig({
  plugins: [nxViteTsPaths()],
  resolve: {
    alias: {
      '@threadplane/langgraph': fileURLToPath(
        new URL(
          '../../../../libs/langgraph/src/public-api.ts',
          import.meta.url
        )
      ),
    },
  },
  test: {
    environment: 'node',
    // Guards against a hang. Some cases are CPU-heavy and pass five seconds on
    // a busy runner.
    testTimeout: 20_000,
    include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
    maxWorkers: 2,
  },
});
