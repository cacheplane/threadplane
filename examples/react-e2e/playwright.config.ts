import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const example = process.env.REACT_EXAMPLE;
if (example !== 'chat' && example !== 'ag-ui') {
  throw new Error(
    'Run examples-chat:e2e-react or examples-ag-ui:e2e-react through Nx.'
  );
}

const cwd = resolve(__dirname, '../..');
const chat = example === 'chat';
const baseURL = chat ? 'http://127.0.0.1:4301' : 'http://localhost:4303';
const port = chat ? 5431 : 5433;

export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  outputDir: resolve(cwd, 'test-results/react', example),
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    {
      command: 'node --import tsx examples/react-e2e/replay.ts',
      cwd,
      port,
      env: { MOCK_PORT: String(port) },
    },
    {
      command: `npx nx run examples-${example}:serve-react`,
      cwd,
      url: baseURL,
      // Give the native app time to close its detached Vite process.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
      timeout: 240_000,
      env: {
        OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`,
        OPENAI_API_KEY: 'test-not-used',
        AG_UI_INTERNAL_TOKEN: '',
        LANGSMITH_TRACING: 'false',
      },
    },
  ],
});
