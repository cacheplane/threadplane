import { defineConfig } from 'vitest/config';
import { runtimeFiles } from './package/runtime-files.mjs';

const made = /chunks\/(?:engine|worker-text)\.js$/;
let files: ReturnType<typeof runtimeFiles> | undefined;
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    {
      // The package build writes these beside the package's own modules.
      name: 'runtime-files',
      enforce: 'pre',
      resolveId: (id) => (made.test(id) ? '\0' + made.exec(id)?.[0] : null),
      load: async (id) =>
        made.test(id)
          ? new Map(Object.entries(await (files ??= runtimeFiles()))).get(
              id.slice(1)
            )
          : null,
    },
  ],
  test: {
    environment: 'node',
    // Guards against a hang. Some cases are CPU-heavy and pass five seconds on
    // a busy runner.
    testTimeout: 20_000,
    include: ['src/**/*.spec.ts'],
    // Avoid starting every Wasm test file at once.
    maxWorkers: 3,
    setupFiles: ['./vitest.setup.ts'],
  },
});
