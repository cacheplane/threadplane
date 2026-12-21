import { expect, test, type Page } from '@playwright/test';

/**
 * A post downloads the code of the figures it renders and no others. Class
 * names are string literals in each figure's module, so they survive
 * minification and mark which figure code a page fetched. Production output
 * only: `next dev` serves unsplit development chunks.
 */
const TRACES_MARKER = 'blog-devices-row';
const RELEASE_MARKER = 'blog-race';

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

  // A post from before the back-catalogue rewrite (which covers 2026-06-20
  // onwards), so it stays free of figures.
  test('a plain post loads no figure code', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/build-a-streaming-chat-ui-in-angular-with-langgraph');
    expect(bodies.length).toBeGreaterThan(0);
    expect(loads(bodies, TRACES_MARKER)).toBe(false);
    expect(loads(bodies, RELEASE_MARKER)).toBe(false);
  });

  test('the traces post loads only its own figures', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/traces-vs-raw-message-history');
    expect(loads(bodies, TRACES_MARKER)).toBe(true);
    expect(loads(bodies, RELEASE_MARKER)).toBe(false);
  });

  test('the release post loads only its own figures', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/threadplane-0-4-0');
    expect(loads(bodies, RELEASE_MARKER)).toBe(true);
    expect(loads(bodies, TRACES_MARKER)).toBe(false);
  });

  test('docs pages load no figure code', async ({ page }) => {
    const bodies = await scriptBodies(page, '/docs');
    expect(bodies.length).toBeGreaterThan(0);
    expect(loads(bodies, TRACES_MARKER)).toBe(false);
    expect(loads(bodies, RELEASE_MARKER)).toBe(false);
  });
});
