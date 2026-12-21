import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Live evaluation of the canonical chat example: real sessions against a real
// `langgraph dev` process and a real model. Never part of CI; run it by hand
// with `npx nx run examples-chat-evals:eval`.
export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: [
      ['@threadplane/core', '../../../libs/core/src/index.ts'],
      ['@threadplane/core/tools', '../../../libs/core/src/tools/index.ts'],
      ['@threadplane/langgraph', '../../../libs/langgraph/src/public-api.ts'],
      ['@threadplane/a2ui', '../../../libs/a2ui/src/index.ts'],
    ].map(([name, path]) => ({
      find: new RegExp(`^${name}$`),
      replacement: fileURLToPath(new URL(path, import.meta.url)),
    })),
  },
  test: {
    environment: 'node',
    // The live evaluations, plus the offline checks of the helpers they use.
    include: ['**/*.eval.spec.ts', 'genui-eval.spec.ts'],
    passWithNoTests: false,
    // The report is printed once every run has been judged.
    disableConsoleIntercept: true,
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 240_000,
    teardownTimeout: 30_000,
  },
});
