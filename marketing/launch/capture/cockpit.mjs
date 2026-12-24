// Capture existing cockpit views with deterministic fixture states. No agent calls.
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const paths = JSON.parse(readFileSync(resolve(root, 'tsconfig.base.json')))
  .compilerOptions.paths;
const out = resolve(import.meta.dirname, '../out/captures');
mkdirSync(out, { recursive: true });
const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  esbuild: { jsx: 'automatic' },
  css: { postcss: { plugins: [] } },
  resolve: {
    alias: [
      {
        find: '@threadplane/react/chat/styles.css',
        replacement: resolve(root, 'libs/react/src/chat/styles.css'),
      },
      ...Object.entries(paths).map(([name, [file]]) => ({
        find: new RegExp('^' + name + '$'),
        replacement: resolve(root, file),
      })),
    ],
  },
  server: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'launch-fixtures',
      enforce: 'pre',
      load(id) {
        if (
          /cockpit\/chat\/(interrupts|generative-ui)\/react\/src\/connection\.ts$/.test(
            id
          )
        )
          return 'export const createConnectedApplication = () => window.fixture';
      },
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          if (req.url !== '/') return next();
          res.setHeader('Content-Type', 'text/html');
          res.end(
            '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><main id="root"></main><script type="module" src="/marketing/launch/capture/frames.jsx"></script>'
          );
        });
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch({});
try {
  const page = await browser.newPage({
    viewport: { width: 540, height: 1150 },
    deviceScaleFactor: 3,
    colorScheme: 'light',
  });
  page.on('pageerror', (e) => console.error(e.message.slice(0, 240)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 180));
  });
  page.setDefaultTimeout(7000);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => !!window.draw);
  await page.addStyleTag({
    content: `
    .tp-chat {--tp-chat-user-bg:#15253e}
  `,
  });
  for (const step of [
    'prompt',
    'start',
    'stream',
    'more',
    'answer',
    'tools',
    'chart',
  ]) {
    await page.evaluate((name) => window.draw(name), step);
    const target = page.locator('#frame');
    if (step === 'tools') {
      await target.screenshot({ path: resolve(out, 'collapsed.png') });
      await page.locator('summary').first().click();
      await page.mouse.move(0, 0);
    }
    await target.screenshot({ path: resolve(out, step + '.png') });
  }
  await page.evaluate(() => window.draw('booking'));
  const card = page.locator('.a2ui-foundation-card');
  const toggle = page.getByRole('switch', { name: 'Nonstop only' });
  const review = page.getByRole('button', { name: 'Review flight' });
  const capture = async (target, name) => {
    await page.mouse.move(0, 0);
    await target.screenshot({
      path: resolve(out, name + '.png'),
      animations: 'disabled',
    });
  };
  await capture(card, 'flight');
  await toggle.check();
  await capture(card, 'nonstop');
  await review.click();
  const dialog = page.getByRole('dialog', {
    name: 'Book flight UA123 for $420?',
  });
  await capture(dialog, 'approve');
} finally {
  await browser.close();
  await server.close();
}
