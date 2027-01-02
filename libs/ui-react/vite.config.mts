import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // The library build maps this import to a declaration file. Tests need the implementation.
  resolve: {
    alias: {
      '@threadplane/design-tokens': fileURLToPath(new URL('../design-tokens/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
  },
});
