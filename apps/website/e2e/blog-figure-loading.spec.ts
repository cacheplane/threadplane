import { expect, test, type Page } from '@playwright/test';

/**
 * A post downloads the code of the figures it renders and no others. Class
 * names are string literals in each figure's module, so they survive
 * minification and mark which figure code a page fetched. Production output
 * only: `next dev` serves unsplit development chunks.
 */
const TRACES_MARKER = 'blog-devices-row';

async function scriptBodies(page: Page, path: string): Promise<string[]> {
  const bodies: Promise<string>[] = [];
  page.on('response', (res) => {
    if (res.request().resourceType() === 'script') bodies.push(res.text().catch(() => ''));
  });
  await page.goto(path, { waitUntil: 'networkidle' });
  for (let step = 0; step < 30; step++) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(80);
  }
  await page.waitForLoadState('networkidle');
  return Promise.all(bodies);
}

const loads = (bodies: string[], marker: string) => bodies.some((body) => body.includes(marker));

test.describe('blog figure code loading', () => {
  test.skip(
    !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
    'Chunk splitting is a property of production output.',
  );

  test('a plain post loads no figure code', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/agent-ui-beyond-chat');
    expect(bodies.length).toBeGreaterThan(0);
    expect(loads(bodies, TRACES_MARKER)).toBe(false);
  });

  test('the traces post loads its own figures', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/traces-vs-raw-message-history');
    expect(loads(bodies, TRACES_MARKER)).toBe(true);
  });

  test('docs pages load no figure code', async ({ page }) => {
    const bodies = await scriptBodies(page, '/docs');
    expect(bodies.length).toBeGreaterThan(0);
    expect(loads(bodies, TRACES_MARKER)).toBe(false);
  });
});
