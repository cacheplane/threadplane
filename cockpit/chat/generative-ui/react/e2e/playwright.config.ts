import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  workers: 1,
  fullyParallel: false,
  timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:4627', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // aimock + real `langgraph dev`, shared with cockpit/chat/generative-ui/angular.
  globalSetup: './global-setup-impl.ts',
  globalTeardown: '../../../../../libs/e2e-harness/src/global-teardown.ts',
  webServer: {
    command:
      'node scripts/react-cockpit/serve.mjs chat-generative-ui',
    cwd: '../../../../..',
    url: 'http://127.0.0.1:4627',
    reuseExistingServer: false,
    timeout: 15000,
  },
});
