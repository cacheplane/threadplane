// Measures the JavaScript a page loads, as a manual and agent check for blog
// work (it is not a CI gate).
//
// Usage: node apps/website/scripts/measure-blog-weight.mjs <baseUrl> <path>...
// Example: node apps/website/scripts/measure-blog-weight.mjs http://localhost:3100 /blog/agent-ui-beyond-chat
//
// Each page opens in Chromium, scrolls to the bottom so on-demand chunks load,
// then waits for the network to settle. Sizes are compressed bytes on the wire.
import { pathToFileURL } from 'node:url';

/**
 * @param {{ url: string; encodedBodySize: number }[]} responses
 * @returns {{ totalKb: number; chunks: string[] }}
 */
export function summarizeScripts(responses) {
  const bytes = responses.reduce((sum, r) => sum + r.encodedBodySize, 0);
  const chunks = responses.map((r) => new URL(r.url).pathname).sort();
  return { totalKb: Math.round((bytes / 1024) * 10) / 10, chunks };
}

async function measure(base, path, browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const scripts = new Map();
  page.on('response', async (res) => {
    if (res.request().resourceType() !== 'script') return;
    const sizes = await res.request().sizes().catch(() => null);
    scripts.set(res.url(), sizes ? sizes.responseBodySize : 0);
  });
  await page.goto(base + path, { waitUntil: 'networkidle' });
  for (let step = 0; step < 40; step++) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(120);
  }
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await context.close();
  return summarizeScripts([...scripts].map(([url, encodedBodySize]) => ({ url, encodedBodySize })));
}

async function main() {
  const [base, ...paths] = process.argv.slice(2);
  if (!base || paths.length === 0) {
    console.error('Usage: node measure-blog-weight.mjs <baseUrl> <path>...');
    process.exit(1);
  }
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  for (const path of paths) {
    const { totalKb, chunks } = await measure(base, path, browser);
    console.log(`${path}  ${totalKb} KB  ${chunks.length} scripts`);
    for (const chunk of chunks) console.log(`  ${chunk}`);
  }
  await browser.close();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
