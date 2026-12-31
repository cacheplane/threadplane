import { defineConfig } from '@playwright/test';

// check.sh mounts only the static playground, these tests and the lockfile's
// JavaScript dependencies. No dev server, model credentials or shared ports.
export default defineConfig({
  testMatch: 'gallery.spec.ts',
  outputDir: '/work/results/gallery',
  snapshotPathTemplate: '{testDir}/baselines/{projectName}/{arg}{ext}',
  updateSnapshots: 'none',
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  webServer: {
    command:
      'node /work/node_modules/http-server/bin/http-server /work/app -a 127.0.0.1 -p 4328 -s',
    url: 'http://127.0.0.1:4328/gallery.html',
  },
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4328',
    deviceScaleFactor: 1,
    contextOptions: { reducedMotion: 'reduce' },
    locale: 'en-US',
    timezoneId: 'UTC',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 960 } } },
    {
      name: 'tablet',
      use: {
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
});
