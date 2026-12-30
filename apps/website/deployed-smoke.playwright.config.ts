import { smokeUserAgent } from './e2e/fixtures/website-requests';
import { defineConfig } from '@playwright/test';
import { smokeDeployment } from './deployed-smoke';
import { RUNTIME_BYPASS_STORAGE_STATE } from './e2e/runtime-bypass-setup';

const { phase, website } = smokeDeployment(process.env);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/deployed-smoke.spec.ts',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  forbidOnly: true,
  globalTimeout: 90_000,
  globalSetup:
    phase === 'preview' ? './e2e/deployed-smoke-setup.ts' : undefined,
  reporter: process.env['WEBSITE_METRICS_PHASE']
    ? [['line'], ['./e2e/reporters/website-cost.ts']]
    : 'line',
  use: {
    baseURL: website,
    userAgent: smokeUserAgent(process.env),
    storageState:
      phase === 'preview' ? RUNTIME_BYPASS_STORAGE_STATE : undefined,
    serviceWorkers: 'block',
    trace: 'off',
    video: 'off',
    viewport: { width: 1440, height: 900 },
  },
});
