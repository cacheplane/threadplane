import { defineConfig } from 'vitest/config';
export default defineConfig({
  root: import.meta.dirname,
  test: {
    environment: 'node',
    // Guards against a hang. Some cases are CPU-heavy and pass five seconds on
    // a busy runner.
    testTimeout: 20_000,
    include: ['src/**/*.spec.ts'],
    // Guest deadlines use wall time. Avoid starting every Wasm test file at
    // once, and do not charge a guest for time the process was set aside.
    maxWorkers: 3,
    setupFiles: ['./vitest.setup.ts'],
  },
});
