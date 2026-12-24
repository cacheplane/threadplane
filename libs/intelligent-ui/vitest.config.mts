import { defineConfig } from 'vitest/config';
export default defineConfig({
  root: import.meta.dirname,
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // Guest deadlines use wall time. Avoid starting every Wasm test file at
    // once, and do not charge a guest for time the process was set aside.
    maxWorkers: 3,
    setupFiles: ['./vitest.setup.ts'],
  },
});
