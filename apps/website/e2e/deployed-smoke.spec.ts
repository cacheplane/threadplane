import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from './fixtures/website-test';
import { selectWorkspaceMode } from './fixtures/workspace-controls';
import {
  smokeDeployment,
  checkScript,
  checkApiHeading,
  checkRuntime,
} from '../deployed-smoke';
import { forwardProtectedDocsRequest } from '../scripts/docs-protected-request';

const { phase, website, examples, bypass } = smokeDeployment(process.env);

async function get(
  request: APIRequestContext,
  path: string,
  mime: string,
  status = 200
) {
  const url = new URL(path, website);
  expect(url.origin).toBe(website);
  const response = await request.get(url.href, {
    maxRedirects: 0,
    headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
  });
  expect(response.url()).toBe(url.href);
  expect(response.status(), path).toBe(status);
  if (mime) expect(response.headers()['content-type']).toContain(mime);
  return response;
}

async function navigate(page: Page, path: string) {
  if (bypass) {
    await page.route(
      (url) => url.origin === website,
      (route) => forwardProtectedDocsRequest(route, bypass)
    );
  }
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-type']).toContain('text/html');
  expect(response?.request().redirectedFrom()).toBeNull();
  expect(page.url()).toBe(website + path);
  if (path.startsWith('/docs/')) {
    const shell = page.locator('[data-workspace-shell]');
    try {
      await expect(shell).toHaveAttribute('data-hydrated', 'true');
    } catch (failure) {
      // A 200 can be a different document or a shell that failed to boot.
      // Keep protected responses, request URLs and browser error text private.
      const html = await response?.text().catch(() => undefined);
      const requests = await page.requests().catch(() => []);
      const errors = await page.pageErrors().catch(() => []);
      const details = {
        shellInResponse: html?.includes('data-workspace-shell'),
        mountedShells: await shell.count().catch(() => undefined),
        failedScriptRequests: requests.filter(
          (request) => request.resourceType() === 'script' && request.failure()
        ).length,
        pageErrors: errors.length,
      };
      console.error('Docs hydration failed', details);
      throw failure;
    }
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://threadplane.ai' + path
    );
  }
}

test.describe('browser', () => {
  test.afterEach(async ({ page }) => {
    // Next prefetches can be cancelled as Playwright closes the page.
    if (bypass) await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('homepage scripts load and the install dialog opens and closes', async ({
    page,
  }) => {
    const failures: string[] = [];
    page.on('response', (res) => {
      if (res.request().resourceType() !== 'script') return;
      try {
        checkScript(
          res.url(),
          website,
          res.status(),
          res.headers()['content-type'] ?? ''
        );
      } catch (error) {
        failures.push(String(error));
      }
    });
    page.on('requestfailed', (req) => {
      const url = new URL(req.url());
      if (url.origin === website && req.resourceType() === 'script')
        failures.push(url.pathname);
    });
    await navigate(page, '/');
    await page.getByRole('button', { name: 'Install Threadplane' }).click();
    const dialog = page.getByRole('dialog', { name: 'Install Threadplane' });
    await expect(dialog.getByTestId('install-command')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(failures).toEqual([]);
  });

  // Immutable and public deployments retain their platform embedding checks.
  if (phase === 'preview') {
    test('Angular streaming switches from Code to the protected Run iframe', async ({
      page,
    }) => {
      await navigate(page, '/docs/angular/langgraph/guides/streaming');
      await selectWorkspaceMode(page, 'Code');
      await expect(
        page.locator('[data-workspace-panel-target="Code"]:visible')
      ).toBeVisible();
      const [document] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.request().resourceType() === 'document' &&
            res.frame() !== page.mainFrame() &&
            (res.status() < 300 || res.status() >= 400)
        ),
        selectWorkspaceMode(page, 'Run'),
      ]);
      expect(document.status()).toBe(200);
      // A static directory may normalize its trailing slash on the same host.
      for (
        let prior = document.request().redirectedFrom();
        prior;
        prior = prior.redirectedFrom()
      ) {
        expect(new URL(prior.url()).origin).toBe(examples);
      }
      checkRuntime(
        document.url(),
        examples,
        website,
        document.headers()['content-security-policy'] ?? ''
      );
      const iframe = page.locator(
        'iframe[title="LangGraph Streaming live example"]'
      );
      const chat = iframe.contentFrame().locator('app-streaming chat');
      await expect(chat).toBeVisible({ timeout: 15_000 });
      expect(await chat.evaluate(() => location.origin)).toBe(examples);
    });
  }

  test('React client tools article hydrates with its diagram', async ({
    page,
  }) => {
    await navigate(page, '/docs/react/chat/guides/client-tools');
    await expect(page.locator('article h1')).toHaveText(
      'Run a client tool in React'
    );
    await expect(
      page.locator('article figure[data-docs-diagram]').first()
    ).toBeVisible();
  });

  test('API symbol hydrates at its canonical URL', async ({ page }) => {
    await navigate(page, '/docs/api/angular/chat/MockAgent');
    await expect(page.locator('article h1')).toHaveText('MockAgent');
  });
});

test('case-sensitive API HTML and Markdown survive alternating requests', async ({
  request,
}) => {
  for (const name of ['MockAgent', 'mockAgent', 'MockAgent']) {
    const path = '/api/angular/chat/' + name;
    const html = await get(request, '/docs' + path, 'text/html');
    checkApiHeading(await html.text(), name, 'html');
    const markdown = await get(
      request,
      '/api/markdown' + path,
      'text/markdown'
    );
    checkApiHeading(await markdown.text(), name, 'markdown');
  }
});

test('static brand mark serves SVG', async ({ request }) => {
  const response = await get(request, '/brand/mark.svg', 'image/svg+xml');
  expect(await response.text()).toContain('<svg');
});

test('dynamic social card returns a PNG', async ({ request }) => {
  const response = await get(request, '/opengraph-image', 'image/png');
  const png = await response.body();
  expect(png.byteLength).toBeGreaterThan(10_000);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});

test('retired telemetry docs permanently redirect to privacy', async ({
  request,
}) => {
  const response = await get(request, '/docs/telemetry', '', 308);
  expect(new URL(response.headers()['location'], website).href).toBe(
    website + '/privacy'
  );
});
