import { expect, test } from './fixtures/website-test';
import { browseDocsTrigger } from './fixtures/workspace-controls';

// Website-only checks. No message submissions or runtime services are needed.
test('mobile content search opens the section and the desktop outline follows it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/api');
  const shell = page.locator('[data-workspace-shell]');
  await expect(shell).toHaveAttribute('data-hydrated', 'true');
  await browseDocsTrigger(page).click();
  await page.getByRole('button', { name: 'Search docs and API' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search documentation' });
  await dialog.getByRole('combobox').fill('throttle configuration');
  const hit = dialog.getByRole('option').filter({
    has: page.locator('.docs-search-result-title', { hasText: /^Throttle configuration$/ }),
  });
  await hit.filter({ hasText: 'Streaming' }).first().click();
  await expect(page).toHaveURL('/docs/angular/langgraph/guides/streaming#throttle-configuration');
  await expect(dialog).toHaveCount(0);
  await expect(shell.locator('#throttle-configuration')).toBeInViewport();
  await expect(shell.locator('.docs-toc')).toBeHidden();

  await page.setViewportSize({ width: 1440, height: 844 });
  await expect(shell.locator('.docs-toc')).toBeVisible();
  await shell.locator('#stream-modes').evaluate((heading) => heading.scrollIntoView());
  await expect(shell.locator('.docs-toc-link[data-active]')).toHaveAttribute('href', '#stream-modes');
  await page.goBack();
  await expect(page).toHaveURL('/docs/api');
  await expect(page.getByRole('searchbox', { name: 'Find an API' })).toBeVisible();
});

test('keyboard search keeps the active result visible on short screens', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 320 });
  await page.goto('/docs/react/getting-started/quickstart');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const trigger = page.getByRole('button', { name: 'Search docs', exact: true }).first();
  await trigger.focus();
  await trigger.press('Enter');
  const input = page.getByRole('combobox', { name: 'Search documentation...' });
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS('outline-style', 'solid');
  await input.fill('streaming');
  await expect(page.getByRole('option').nth(4)).toBeVisible();
  for (let i = 0; i < 4; i++) await input.press('ArrowDown');
  const active = page.getByRole('option', { selected: true });
  await expect(active).toBeInViewport({ ratio: 0.99 });
  await expect(active.locator('.docs-search-result-title')).toHaveCSS('text-decoration-line', 'underline');
  await expect(active).toHaveAttribute('id', 'docs-search-opt-4');
  await expect(input).toHaveAttribute('aria-activedescendant', 'docs-search-opt-4');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Search all frameworks' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('search limits default results to the selected framework and shared material', async ({ request }) => {
  for (const framework of ['angular', 'react']) {
    const response = await request.get(`/api/docs-search?q=streaming&framework=${framework}`);
    expect(response.ok()).toBe(true);
    const { results } = await response.json();
    expect(results.length).toBeGreaterThan(0);
    for (const hit of results) {
      expect([framework, 'shared', undefined]).toContain(hit.scope);
      expect(hit.href).not.toMatch(framework === 'react' ? /^\/docs\/angular\// : /^\/docs\/react\//);
      expect(hit.href).not.toContain('frontend=');
    }
  }
  const broader = await request.get('/api/docs-search?q=streaming&framework=react&allFrameworks=true');
  const { results } = await broader.json();
  expect(results.some((hit: { scope: string }) => hit.scope === 'angular')).toBe(true);
  expect(results.some((hit: { scope: string }) => hit.scope === 'react')).toBe(true);
});

test('the React search dialog labels broader results and opens the canonical React topic', async ({ page }) => {
  await page.goto('/docs/react/getting-started/quickstart');
  await page.getByRole('button', { name: 'Search docs', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Search documentation' });
  await dialog.getByRole('combobox', { name: 'Search documentation...' }).fill('streaming');
  const labels = dialog.locator('.docs-search-result-lib');
  await expect(labels.filter({ hasText: 'React' }).first()).toBeVisible();
  await expect(labels.filter({ hasText: 'Angular' })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: 'Search all frameworks' }).check();
  await expect(labels.filter({ hasText: 'Angular' }).first()).toBeVisible();
  const reactStreaming = dialog.getByRole('option').filter({ hasText: 'LangGraph · React' })
    .filter({ has: page.locator('.docs-search-result-title', { hasText: /^Streaming$/ }) }).first();
  await reactStreaming.click();
  await expect(page).toHaveURL('/docs/react/langgraph/guides/streaming');
  await expect(page.getByRole('heading', { name: 'Stream an answer from LangGraph', exact: true })).toBeVisible();
});

test('Markdown exports and sitemap retain each document canonical framework', async ({ request }) => {
  const react = await request.get('/api/markdown/react/langgraph/guides/streaming');
  expect(react.ok()).toBe(true);
  const markdown = await react.text();
  expect(markdown).toContain('# Stream an answer from LangGraph');
  expect(markdown).toContain('useAgent');
  expect(markdown).toContain('/docs/react/langgraph/concepts/conversation-turns');
  expect(markdown).not.toContain('/docs/angular/langgraph/concepts/conversation-turns');
  const angular = await request.get('/api/markdown/angular/langgraph/guides/streaming');
  expect(angular.ok()).toBe(true);
  expect(await angular.text()).toContain('# Streaming');
  expect(await angular.text()).not.toContain('# Stream an answer from LangGraph');
  const missing = await request.get('/api/markdown/react/langgraph/concepts/angular-signals');
  expect(missing.status()).toBe(404);
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml).toContain('/docs/react/langgraph/guides/streaming</loc>');
  expect(xml).toContain('/docs/angular/langgraph/guides/streaming</loc>');
  expect(xml).toContain('/docs/shared/middleware/getting-started/introduction</loc>');
  expect(xml).not.toContain('/docs/langgraph/guides/streaming</loc>');
  expect(xml).not.toContain('frontend=');
});

test('new React onboarding and component guides appear in search and Markdown exports', async ({ request }) => {
  for (const [query, href] of [
    ['Install the LangGraph adapter', '/docs/react/langgraph/getting-started/installation'],
    ['Install Threadplane for React', '/docs/react/chat/getting-started/installation'],
  ]) {
    const response = await request.get(`/api/docs-search?q=${encodeURIComponent(query)}&framework=react`);
    expect(response.ok()).toBe(true);
    const { results } = await response.json();
    expect(results.map((hit: { href: string }) => hit.href)).toContain(href);
  }
  for (const [id, heading] of [
    ['langgraph/getting-started/installation', 'Install the LangGraph adapter'],
    ['langgraph/concepts/conversation-turns', 'Follow a conversation in React'],
    ['chat/components/chat-popup', 'ChatPopup'],
    ['ag-ui/getting-started/quickstart', 'Connect React to an AG-UI endpoint'],
    ['render/getting-started/quickstart', 'Build your first interactive view in React'],
    ['render/concepts/how-it-works', 'How json-render works'],
  ]) {
    const exported = await request.get(`/api/markdown/react/${id}`);
    expect(exported.ok(), id).toBe(true);
    const text = await exported.text();
    expect(text, id).toContain(`# ${heading}`);
    expect(text, id).not.toMatch(/experimental.*React|React preview/i);
    expect(text, id).not.toContain('/docs/angular/langgraph/concepts/conversation-turns');
  }
  const xml = await (await request.get('/sitemap.xml')).text();
  expect(xml).toContain('/docs/react/langgraph/getting-started/installation</loc>');
  expect(xml).toContain('/docs/react/chat/components/chat-popup</loc>');
});
