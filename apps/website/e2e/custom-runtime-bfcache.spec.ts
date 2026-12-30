import { expect, test, type Page } from './fixtures/website-test';

const LANGGRAPH_PATH = '/docs/angular/langgraph/guides/streaming';
const FIXTURE_ORIGIN = 'http://127.0.0.1:4399';
const FIXTURE_KEY = 'test-key-redact-me';

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Page and workspace tools', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(page.locator('[data-runtime-target-settings]')).toBeVisible();
}

test('clears its memory-only target on an actual persisted BFCache restore', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await request.delete(`${FIXTURE_ORIGIN}/__bfcache`);
  await page.addInitScript(
    (fixture) => {
      addEventListener('pageshow', (event) => {
        if (event.persisted) {
          setTimeout(() => {
            const settings = document.querySelector(
              '[data-runtime-target-settings]'
            );
            const targetKind =
              settings?.getAttribute('data-runtime-target-kind') === 'shared'
                ? 'shared'
                : 'other';
            const sensitiveState = [
              location.href,
              JSON.stringify(history.state),
              JSON.stringify(localStorage),
              JSON.stringify(sessionStorage),
              document.cookie,
              document.documentElement.outerHTML,
            ].join('\n');
            const privacy = sensitiveState.includes(fixture.key)
              ? 'dirty'
              : 'clean';
            void fetch(`${fixture.origin}/__bfcache/${targetKind}/${privacy}`, {
              mode: 'no-cors',
              cache: 'no-store',
            });
          }, 0);
        }
      });
    },
    { origin: FIXTURE_ORIGIN, key: FIXTURE_KEY }
  );
  // Stay in Docs mode so no runtime iframe or pending child navigation can
  // make the top-level page ineligible for BFCache. The provider and Settings
  // lifecycle are mounted identically in Docs and Run.
  await page.goto(LANGGRAPH_PATH);
  await openSettings(page);
  const settings = page.locator('[data-runtime-target-settings]');
  await settings.getByRole('radio', { name: 'Custom LangSmith' }).check();
  await settings
    .locator('input[name="rtu"]')
    .fill(`${FIXTURE_ORIGIN}/case/bfcache/langgraph/success`);
  await settings.locator('input[name="rts"]').fill(FIXTURE_KEY);
  await settings.getByRole('button', { name: 'Use custom target' }).click();
  await expect(settings).toHaveAttribute(
    'data-runtime-target-kind',
    'langsmith'
  );
  const runtimeFrame = page.locator(
    'iframe[title="LangGraph Streaming live example"]'
  );
  await expect(runtimeFrame).toHaveAttribute(
    'src',
    /^http:\/\/localhost:4300\//
  );
  await expect(
    page.locator('[data-runtime-section]').getByText('Ready', { exact: true })
  ).toBeVisible({ timeout: 15_000 });
  // Detach the mount point after the real handshake. Removing just the
  // iframe lets React mount a replacement when pagehide resets the target.
  // That navigation evicts the entire document from Chromium's BFCache.
  await runtimeFrame.evaluate((frame) => frame.parentElement!.remove());
  await expect(settings).toHaveAttribute('data-runtime-target-kind', 'langsmith');

  // A cross-site top-level navigation forces Chromium to create a distinct
  // browsing instance; same-site Next routes are intentionally not BFCache
  // candidates (`BrowsingInstanceNotSwapped`).
  await page.goto('http://localhost:4300/');
  // Playwright intentionally does not support BFCache restores because they
  // have no network navigation event. Trigger the browser history operation
  // natively and verify the persisted pageshow beacon out-of-band instead of
  // asking Playwright to synchronize to the restored page.
  await page.evaluate(() => history.back());
  await expect
    .poll(async () => {
      const response = await request.get(`${FIXTURE_ORIGIN}/__bfcache`);
      return response.json();
    })
    .toEqual({ persisted: true, targetKind: 'shared', privacy: 'clean' });
});
