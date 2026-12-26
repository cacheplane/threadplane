import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [nxViteTsPaths()],
  test: {
    // Leave room for concurrent builds without raising Vitest's watch-mode limit.
    ...(availableParallelism() > 8 ? { maxWorkers: 4 } : {}),
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    passWithNoTests: false,
  },
});
