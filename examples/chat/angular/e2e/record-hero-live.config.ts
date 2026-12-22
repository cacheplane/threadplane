/**
 * Record a live LangGraph walkthrough. The separate poster config plays back
 * the resulting fixture in both themes without another model call.
 *
 * `public/hero-replay.json` is shipped behind a pill that reads "Replaying a
 * recorded LangGraph run", so the words in it have to be words a model actually
 * said. Recording through aimock makes the stream events real but the prose
 * authored, which the pill then misrepresents.
 *
 * Start both servers before running this config. LangGraph reads the Python
 * example's .env and can override an exported OPENAI_API_KEY. Set the key in
 * that ignored file as described in examples/chat/python/README.md.
 *
 *   # 1. backend on :2024, pointed at the real API
 *   npx nx run examples-chat-python:serve
 *
 *   # 2. the demo on :4200 (dev build — /hero?record=1 is inert in production)
 *   npx nx serve examples-chat-angular --port 4200
 *
 *   # 3. one take
 *   npx playwright test -c examples/chat/angular/e2e/record-hero-live.config.ts record-hero-fixture
 *
 * Takes vary: the model is free to answer how it likes, so record several and
 * commit the best complete one. The recorder checks all three runs, the
 * approval dialog and the rendered Foundation form before writing. Picking
 * a take is the same latitude a demo video has. Editing what the model said is
 * not: that is what this config exists to stop.
 *
 * The timeout is far longer than the replay config's because a real run streams
 * at model speed, with reasoning, instead of at aimock speed.
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '**/record-hero-fixture.record.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 600_000,
  use: {
    baseURL: 'http://localhost:4200',
    viewport: { width: 1200, height: 720 },
  },
  outputDir: './.record-output',
});
