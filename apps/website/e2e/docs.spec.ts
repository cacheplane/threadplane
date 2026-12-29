import { test, expect } from '@playwright/test';
import { galleryCatalogs, type GalleryLibrary } from '../src/lib/gallery-catalogs';
import galleries from '../src/lib/docs-galleries.json';
import { browseDocsTrigger } from './fixtures/workspace-controls';

// Navigation exercises the public docs shell. Layout tests use the static entry
// directly so the component viewport matches the exact widths under test.
const galleryBrowser = '[data-workspace-shell] iframe.docs-gallery-browser';

test.describe('Docs landing page', () => {
  test('renders the start-here funnel + search prompt', async ({ page }) => {
    await page.goto('/docs');

    // Hero
    await expect(page.locator('#docs-heading')).toBeVisible();
    await expect(page.locator('#docs-heading')).toHaveText(/Start building\s*with Threadplane\./);

    // Step headings (match the label text; the numbered badge is a separate aria-hidden span)
    await expect(page.getByText('Pick your backend').first()).toBeVisible();
    await expect(page.getByText('Generative UI').first()).toBeVisible();
    await expect(page.getByText('Chat UI').first()).toBeVisible();

    // Step 1 — backend quickstart links
    await expect(page.locator('main a[href="/docs/angular/langgraph/getting-started/quickstart"]').first()).toBeVisible();
    await expect(page.locator('main a[href="/docs/angular/ag-ui/getting-started/quickstart"]').first()).toBeVisible();

    // Vendor logo marks on the fork cards
    await expect(page.locator('main img[src="/logos/langgraph.svg"]').first()).toBeVisible();
    await expect(page.locator('main img[src="/logos/ag-ui.svg"]').first()).toBeVisible();
    await expect(page.locator('main img[src="/logos/providers/google.svg"]').first()).toBeVisible();
    await expect(page.locator('main img[src="/logos/surface/vercel.svg"]').first()).toBeVisible();

    // Install snippet copy buttons
    await page.locator('.docs-entry-install summary').first().click();
    await expect(page.locator('main button[aria-label="Copy install command"]').first()).toBeVisible();

    // Step 2 — generative UI links
    await expect(page.locator('main a[href="/docs/angular/a2ui/getting-started/introduction"]').first()).toBeVisible();
    await expect(page.locator('main a[href="/docs/angular/render/getting-started/introduction"]').first()).toBeVisible();

    // Step 3 — chat
    await expect(page.locator('main a[href="/docs/angular/chat/getting-started/introduction"]').first()).toBeVisible();

    // Helper links
    await expect(page.locator('main a[href="/docs/choosing-an-adapter"]').first()).toBeVisible();
    const comparison = page.getByRole('link', { name: /Compare approaches/ });
    await expect(comparison).toBeVisible();
    await expect(comparison).toHaveAttribute('href', '/blog/json-render-vs-a2ui-choosing');

    // The retired telemetry library must not reappear as a card.
    await expect(page.locator('main a[href^="/docs/telemetry"]')).toHaveCount(0);

    // Search prompt
    await expect(page.getByText('Looking for something specific?').first()).toBeVisible();

    await comparison.click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('json-render vs A2UI');
  });
});

test.describe('Docs slug page', () => {
  const route = '/docs/angular/langgraph/getting-started/introduction';

  test('keeps page scroll fixed when focusing the last control-plane nav link', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto(route);

    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true',
    );

    const pane = page.locator(
      '[data-workspace-desktop-navigation] [data-control-plane-pane]',
    );
    await expect(pane).toBeVisible();
    // Compact navigation opens only the current section by default. Expand
    // the tree so focusing a deep link genuinely exercises pane scrolling.
    for (const toggle of await pane.locator('.docs-sidebar-section-toggle').all()) {
      if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    }
    const lastNavLink = pane.locator('.docs-sidebar-section-link').last();
    await expect(lastNavLink).toBeVisible();
    expect(await pane.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    await pane.evaluate((element) => {
      element.scrollTop = 0;
    });
    await page.evaluate(() => window.scrollTo(0, 0));

    await lastNavLink.focus();

    await expect.poll(() => pane.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('renders the hydrated docs page composition', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(route);
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true',
    );

    await test.step('renders reading toolbar + h1 + sidebar', async () => {
      await expect(page.locator('aside').first()).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Documentation modes', exact: true })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Documentation section', exact: true })).toBeVisible();
      await expect(page.locator('article').first()).toBeVisible();
      await expect(page.locator('article h1').first()).toHaveText('LangGraph for Angular');
    });

    await test.step('renders the branded chrome (sidebar mark, section context, prev/next direction)', async () => {
      // Sidebar shows the active library's logo mark
      await expect(page.locator('aside img[src="/logos/langgraph.svg"]').first()).toBeVisible();
      const context = page.getByRole('navigation', { name: 'Documentation section', exact: true });
      await expect(context).toContainText('LangGraph');
      await expect(context).toContainText('Getting Started');
      const pagination = page.getByRole('navigation', { name: 'Previous and next page' });
      const next = pagination.getByRole('link', { name: /^Next / });
      await expect(next).toBeVisible();
      await expect(next.locator('svg[aria-hidden="true"]')).toBeVisible();
      await expect(page.locator('.docs-index-search-button [data-ui="pill"]')).toBeVisible();
      // Per-page LLM actions live in the workspace header menu, the only
      // three-dot menu on the page.
      await expect(page.locator('button[aria-label="Page actions"]')).toHaveCount(0);
      const tools = page.getByRole('button', { name: 'Page and workspace tools', exact: true });
      await tools.click();
      await expect(page.getByRole('menuitem', { name: 'Open in ChatGPT', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(tools).toBeFocused();
    });

    await test.step('section context links to the library introduction', async () => {
      const context = page.getByRole('navigation', { name: 'Documentation section', exact: true });
      await expect(context.getByRole('link', { name: 'LangGraph', exact: true })).toHaveAttribute('href', route);
    });

    await test.step('renders DocsPrevNext at the bottom (next-only for the first page)', async () => {
      const prevNext = page.locator('nav[aria-label="Previous and next page"]').first();
      await expect(prevNext).toBeVisible();
    });

    await test.step('headings have ID anchors for hash links', async () => {
      const h2 = page.locator('article h2').first();
      await expect(h2).toBeVisible();
      const id = await h2.getAttribute('id');
      expect(id).toBeTruthy();
      expect(id?.length).toBeGreaterThan(0);
    });

    await test.step('section context renders exactly once', async () => {
      await expect(page.getByRole('navigation', { name: 'Documentation section', exact: true })).toHaveCount(1);
    });
  });

  test('heading permalinks carry no glyph in the text, only a CSS ::before', async ({ page }) => {
    await page.goto(route);

    // The workspace shell re-renders the article on hydration; before that,
    // computed styles on its subtree can read as empty on a cold CI server.
    // Same gate the control-plane tests above use.
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true',
    );

    const h2 = page.locator('article h2').first();
    await expect(h2).toBeVisible();

    // The `#` must never be a text node: extracted heading text feeds search
    // snippets, the page outline, and anything summarizing the DOM.
    expect((await h2.textContent())?.trim()).not.toContain('#');

    // ...which means the visible affordance hangs entirely on one CSS rule
    // (`.docs-prose h2 .heading-anchor::before` in global.css). jsdom cannot
    // resolve pseudo-element content, so this is the only place it is guarded.
    // Poll: stylesheet application can trail hydration on a cold dev server.
    const anchor = h2.locator('a.heading-anchor');
    await expect(anchor).toHaveCount(1);
    await expect
      .poll(() =>
        anchor.evaluate((el) => getComputedStyle(el, '::before').content)
      )
      .toBe('"#"');
  });

  test('finds a term that appears only in body prose and lands on its section', async ({ page }) => {
    // Desktop breakpoint: the "Search docs" control-plane button is directly
    // visible without opening the mobile navigation dialog first (see
    // workspace-shell.spec.ts's desktop-rail tests).
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(route);

    // Open by clicking the trigger, matching workspace-shell.spec.ts. A
    // keyboard shortcut would depend on how the runner maps Meta, and the
    // button is the affordance a real user has anyway. The control may also
    // exist in the mobile drawer's DOM, so scope to the first match.
    await page.getByRole('button', { name: 'Search docs' }).first().click();

    const dialog = page.getByRole('dialog', { name: 'Search documentation' });
    await expect(dialog).toBeVisible();

    // "checkpointer" is prose inside the persistence guide (7 occurrences
    // outside fenced code) and is in no page title anywhere in
    // docs-config.ts, so a title-only search returns nothing for it. This
    // only passes if server-side content search is genuinely wired up.
    await dialog
      .getByRole('combobox', { name: 'Search documentation...' })
      .fill('checkpointer');

    const hit = dialog.getByRole('option').filter({ hasText: /checkpointer/i }).first();
    await expect(hit).toBeVisible({ timeout: 10000 });

    // Prove the match came from server-side content search, not the instant
    // client-side title matcher: it must sit under the "In page content"
    // group, and its own row must show a snippet containing the term (a
    // future regression that merely surfaced a title match must not keep
    // this green).
    await expect(dialog.getByText('In page content')).toBeVisible();
    await expect(hit.locator('.docs-search-result-snippet')).toContainText(/checkpointer/i);

    await Promise.all([
      page.waitForURL(/\/docs\/[a-z0-9-]+\/.*#.+/),
      hit.click(),
    ]);

    // The deep link must land on a real section anchor, not just a
    // well-formed but dangling fragment that scrolls nowhere.
    await expect(page).toHaveURL(/\/docs\/[a-z0-9-]+\/.*#.+/);
    const url = new URL(page.url());
    expect(url.hash.length).toBeGreaterThan(1);
    await expect(page.locator(url.hash)).toBeVisible();
  });

  test('search shows the empty state for a term that appears nowhere in the docs', async ({ page }) => {
    // Negative control: without this, a matcher that returns everything for
    // everything would make the content-hit test above pass by accident.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(route);

    await page.getByRole('button', { name: 'Search docs' }).first().click();

    const dialog = page.getByRole('dialog', { name: 'Search documentation' });
    await expect(dialog).toBeVisible();

    // Confirmed absent from the whole docs content/config tree via grep.
    await dialog
      .getByRole('combobox', { name: 'Search documentation...' })
      .fill('zqxvantibrackle');

    await expect(dialog.getByText('No results found')).toBeVisible({ timeout: 10000 });
    await expect(dialog.getByRole('option')).toHaveCount(0);
  });
});

test.describe('a2ui docs', () => {
  test('quickstart renders with sidebar + article', async ({ page }) => {
    await page.goto('/docs/angular/a2ui/getting-started/quickstart');
    await expect(page.locator('aside').first()).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();
    await expect(page.locator('article h1').first()).toHaveText('Build a guest form in Angular');
  });

  test('sidebar lists the new guides', async ({ page }) => {
    await page.goto('/docs/angular/a2ui/getting-started/quickstart');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    const sidebar = page.locator('[data-workspace-desktop-navigation]');
    const guides = sidebar.getByRole('button', { name: 'Guides', exact: true });
    await expect(guides).toHaveAttribute('aria-expanded', 'false');
    await guides.click();
    await expect(guides).toHaveAttribute('aria-expanded', 'true');
    await expect(sidebar.getByRole('link', { name: 'Component Gallery' })).toHaveAttribute('href', galleries.a2ui.path);
    for (const [title, slug] of [
      ['Message Protocol', 'message-protocol'],
      ['Data Model', 'data-model'],
      ['Validating & Adapting', 'adapters-and-validation'],
    ]) {
      const link = sidebar.getByRole('link', { name: title, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', `/docs/angular/a2ui/guides/${slug}`);
    }
  });
});

test('the docs gallery directory links to each default catalog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const assets: string[] = [];
  const documents: string[] = [];
  page.on('request', request => {
    if (request.url().includes('-gallery/')) assets.push(request.url());
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(request.url());
    }
  });
  await page.goto('/docs');
  await expect(page.locator('[data-workspace-shell]')).toBeVisible();
  await page.getByRole('link', { name: 'Browse galleries' }).click();
  await expect(page).toHaveURL(/\/docs\/galleries$/, { timeout: 15000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Component galleries', exact: true })).toBeVisible();
  await expect(page.locator('a[data-docs-navlink][aria-current="page"]', { hasText: 'Component galleries' })).toBeVisible();
  expect(assets).toEqual([]);
  for (const [library, gallery] of Object.entries(galleries)) {
    const card = page.getByRole('article', {
      name: gallery.title,
      exact: true,
    });
    const prefix = gallery.path + '#' + (gallery.catalog ? gallery.catalog + '/' : '');
    for (const name of gallery.featured) {
      await expect(card.getByRole('link', { name, exact: true })).toHaveAttribute('href', prefix + name);
    }
    await expect(
      card.getByRole('link', { name: 'Open ' + gallery.title + ' gallery' })
    ).toHaveAttribute('href', gallery.path);
    await card
      .getByRole('link', { name: gallery.featured[0], exact: true })
      .click();
    await expect(page).toHaveURL(prefix + gallery.featured[0]);
    await expect(page.getByRole('heading', {
      level: 1, name: gallery.title + ' component gallery', exact: true,
    })).toHaveCount(1);
    await expect(page.locator(galleryBrowser)).toHaveAttribute('src', gallery.entry + '?workspace');
    const frame = page.frameLocator(galleryBrowser);
    await expect(frame.locator('main > article')).toHaveCount(1);
    await expect(frame.locator('.native.angular')).toHaveCount(1);
    await expect(frame.locator('.native.react, #gallery-navigation')).toHaveCount(0);
    expect(assets.filter((url) => url.endsWith(gallery.entry + '?workspace'))).toHaveLength(1);
    await expect(frame.locator('#' + gallery.featured[0])).toBeInViewport();
    const components = page.locator('[data-workspace-desktop-navigation] .docs-gallery-branch');
    for (const name of gallery.featured) {
      const group = galleryCatalogs[library as GalleryLibrary].find(entry => entry.name === name)?.group;
      if (!group) throw new Error(`Missing gallery group for ${name}`);
      const toggle = page.locator('.docs-gallery-toggle').filter({hasText: group});
      if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
      await expect(components.locator('a[href="' + prefix + name + '"]')).toHaveText(name);
    }
    await page.locator('[data-workspace-desktop-navigation] a[data-docs-navlink][href="/docs/galleries"]').click();
    await expect(page).toHaveURL(/\/docs\/galleries$/);
    await expect(page.locator(galleryBrowser)).toHaveCount(0);
  }
  expect(assets.some((url) => /foundation/i.test(url))).toBe(false);
  expect(documents).toEqual([new URL('/docs', page.url()).href]);
});

test('shared A2UI gallery supports search and shareable component URLs', async ({
  page,
}) => {
  await page.goto('/docs');
  await page
    .getByRole('link', { name: 'Browse the A2UI component gallery' })
    .click();
  await expect(page).toHaveURL(/\/docs\/galleries\/a2ui$/);
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('#Card')).toBeVisible();
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: /Search documentation/ });
  await search.fill('slid');
  await search.press('Enter');
  await expect(page).toHaveURL(/#Basic\/Slider$/);
  await page.reload();
  await expect(frame.locator('#Slider')).toBeInViewport();
  await expect(frame.locator('#Card')).not.toBeInViewport();
  await page.goto('/docs/galleries/a2ui#Foundation/Slider');
  await expect(frame.getByText(/Select Foundation to open/)).toBeVisible();
  const toolbar = page.locator('[data-workspace-toolbar]');
  await toolbar.getByRole('button', { name: /Foundation.*Experimental/ }).click();
  await expect(frame.locator('[data-a2ui-id="root"]')).toHaveCount(1);
  await expect(frame.locator('pre')).toContainText('extension.catalogs');
  await expect(frame.locator('#Slider')).toBeInViewport();
  await expect(page).toHaveURL(/#Foundation\/Slider$/);
  await toolbar.getByRole('button', { name: 'Basic' }).click();
  await expect(page).toHaveURL(/#Basic\/Slider$/);
  await page.locator('button[data-framework-control]').click();
  await page.getByRole('menuitemradio', { name: 'React' }).click();
  await frame.locator('.component-meta').getByRole('link', { name: /React/ }).click();
  await expect(page).toHaveURL('/docs/react/a2ui/getting-started/introduction', { timeout: 15000 });
  await expect(page.locator('article a[href="/docs/galleries/a2ui"]').first()).toBeVisible();
});

test('gallery tree labels stay aligned and the A2UI toggle preserves equivalent controls', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(galleries.a2ui.path + '#Basic/CheckBox');
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('#CheckBox .native')).toBeVisible();
  const tree = page.getByRole('group', { name: 'Component galleries' });
  const starts = await tree.locator('.docs-gallery-component').evaluateAll(links =>
    links.map(link => {
      const range = document.createRange();
      range.selectNodeContents(link);
      return range.getBoundingClientRect().left;
    })
  );
  expect.soft(new Set(starts).size).toBe(1);
  const catalog = page.getByRole('group', { name: 'A2UI catalog' });
  await catalog.getByRole('button', { name: /Foundation/ }).click();
  await expect(page).toHaveURL(/#Foundation\/Checkbox$/);
  await expect(tree.locator('[aria-current="location"]')).toHaveText('Checkbox');
  await expect(frame.locator('#Checkbox .native')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await catalog.getByRole('button', { name: 'Basic' }).click();
  await expect(frame.locator('#CheckBox .native')).toBeVisible();
  await expect(page).toHaveURL(/#Basic\/CheckBox$/);
});

test('gallery segments stay in place and the full menu fits a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(galleries.chat.path + '#ToolActivity');
  const frame = page.frameLocator(galleryBrowser);
  const states = frame.getByRole('group', { name: 'Preview state' });
  const running = states.getByRole('button', { name: 'Running' });
  for (const width of [1366, 600, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await running.click();
    const start = await running.boundingBox();
    await states.getByRole('button', { name: 'More' }).click();
    await states.getByRole('button', { name: 'Unknown' }).click();
    await expect(states.getByRole('button', { name: 'Unknown', pressed: true })).toBeFocused();
    expect.soft(await running.boundingBox()).toEqual(start);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(states.getByRole('button', { name: 'Pending' })).toHaveCount(0);
  await states.getByRole('button', { name: 'Unknown' }).click();
  const choices = states.getByRole('group', { name: 'Choose a state' });
  await expect(choices.getByRole('button', { name: 'Receipt' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(states.getByRole('button', { name: 'Unknown' })).toBeFocused();
  await states.getByRole('button', { name: 'Unknown' }).click();
  await choices.getByRole('button', { name: 'Receipt' }).click();
  await expect(states.getByRole('button', { name: 'Receipt', pressed: true })).toBeFocused();
});

test('gallery state, API link and snippet follow the docs framework without reloading the frame', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(galleries.chat.path + '#ToolActivity');
  const preview = page.frameLocator(galleryBrowser);
  const states = preview.getByRole('group', { name: 'Preview state' });
  const tree = page.getByRole('group', { name: 'Component galleries' });
  await expect(tree.locator('[aria-current="location"]')).toHaveText('ToolActivity');
  await states.getByRole('button', { name: 'Running' }).click();
  await expect(preview.locator('.native.angular')).toBeVisible();
  await expect(preview.getByRole('link', { name: 'Angular ToolActivity API' })).toBeVisible();
  await expect(preview.locator('.usage pre')).toContainText('<chat-tool-activity');
  await page.locator('button[data-framework-control]').click();
  await page.getByRole('menuitemradio', { name: 'React' }).click();
  await expect(preview.locator('.native.react')).toHaveCount(1);
  await expect(preview.locator('.native.angular')).toHaveCount(0);
  await expect(preview.getByRole('link', { name: 'React ToolActivity API' })).toBeVisible();
  await expect(preview.locator('.usage pre')).toContainText('<ToolActivity');
  await expect(states.getByRole('button', { name: 'Running', pressed: true })).toBeVisible();
  await states.getByRole('button', { name: 'More' }).click();
  await states.getByRole('button', { name: 'Receipt' }).click();
  await page.setViewportSize({ width: 320, height: 800 });
  const receipt = states.getByRole('button', { name: 'Receipt', pressed: true });
  await expect(receipt).toBeVisible();
  await receipt.press('Enter');
  await page.keyboard.press('Escape');
  await expect(receipt).toBeFocused();
  await expect(states.getByRole('group', { name: 'Choose a state' })).toHaveCount(0);
  await preview.locator('[rel="prev"]').click();
  await expect(page).toHaveURL(galleries.chat.path + '#Trace');
  await expect(preview.locator('#Trace .native.react')).toBeVisible();
  await page.goBack();
  await expect(preview.locator('#ToolActivity .native.react')).toBeVisible();
});

test('Answer UI runs the displayed examples in the browser', async ({ page }) => {
  await page.goto('/answer-ui');
  const hero = page.locator('.pd-hero');
  const examples = hero.getByRole('group', { name: 'Examples' });
  const preview = hero.locator('.pd-stage');
  await examples.getByRole('button', { name: 'Savings' }).click();
  await expect(preview.getByText('21 months')).toBeVisible();
  await preview.getByRole('slider').press('End');
  await expect(preview.getByText('7 months')).toBeVisible();
  for (const [name, text] of [['Bar chart', 'An eight-hour day'], ['Sequence', 'A slider change'], ['Compass', 'Runway wind']]) {
    await examples.getByRole('button', { name }).click();
    await expect(preview).toContainText(text);
  }
});

test('the mobile gallery opens a component from the landing page in the full browser window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto('/a2ui');
  const gallery = page.locator('#components');
  await gallery.getByRole('searchbox').fill('Slider');
  await gallery.getByRole('link', { name: 'Slider', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/galleries\/a2ui#Basic\/Slider$/);
  const browser = page.frameLocator(galleryBrowser);
  await expect(browser.locator('#Slider')).toBeInViewport();
  await browser.getByRole('button', { name: 'Dark mode' }).click();
  await expect(browser.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(browser.locator('body')).toHaveCSS('background-color', 'rgb(11, 22, 34)');
  await expect(browser.locator('body')).toHaveCSS('color', 'rgb(245, 245, 245)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390
  );
});

for (const [library, example, angular, react] of [
  ['chat', 'ChatInput', '<chat-input', '<ChatInput'],
  ['a2ui', 'TextField', '<a2ui-surface', '<A2uiSurface'],
  ['render', 'Card', '<render-spec', '<RenderSpec'],
] as const) {
  test(`${library} usage snippets pair on desktop and switch tabs on mobile`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            document.body.dataset.copied = text;
          },
        },
      });
    });
    await page.goto(galleries[library].entry + '?compare');
    const row = page.locator('#' + example);
    const toggle = row.getByRole('button', {
      name: 'View ' + example + ' code',
    });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const code = row.locator('pre');
    await expect(code).toHaveCount(2);
    await expect(code.first()).toContainText(angular);
    await expect(code.last()).toContainText(react);
    const [left, right] = await Promise.all([
      code.first().boundingBox(),
      code.last().boundingBox(),
    ]);
    if (!left || !right) throw new Error('Expected two visible snippets');
    expect(left.y).toBe(right.y);
    expect(right.x).toBeGreaterThan(left.x);
    const [html, tsx] = await code.allTextContents();
    await row.getByRole('button', { name: 'Copy Angular snippet' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied', html);
    await page.setViewportSize({ width: 360, height: 810 });
    await expect(code).toHaveCount(1);
    await row.getByRole('tab', { name: 'Angular' }).press('ArrowRight');
    await expect(row.getByRole('tab', { name: 'React' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(code).toHaveText(tsx);
    await row.getByRole('button', { name: 'Copy React snippet' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied', tsx);
    const json = row.getByRole('tab', { name: 'JSON' });
    if (library === 'chat') {
      await expect(json).toHaveCount(0);
    } else {
      await json.click();
      await row.getByRole('button', { name: 'Copy JSON' }).click();
      const [source] = await code.allTextContents();
      await expect(page.locator('body')).toHaveAttribute('data-copied', source);
      expect(JSON.parse(source)).toHaveProperty(
        library === 'render' ? 'elements' : 'createSurface'
      );
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(360);
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(code).toHaveCount(0);
  });
}

test('keyboard users can select the snippet when clipboard access is blocked', async ({
  page,
  browserName,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.setViewportSize({ width: 320, height: 810 });
  await page.goto(galleries.chat.entry + '?compare');
  const row = page.locator('#GenerativeUiSkeleton');
  const toggle = row.getByRole('button', {
    name: 'View GenerativeUiSkeleton code',
  });
  await toggle.press('Enter');
  const angular = row.getByRole('tab', { name: 'Angular' });
  await expect(angular).toBeFocused();
  await angular.press('End');
  await page.keyboard.press(
    browserName === 'webkit' && process.platform === 'darwin'
      ? 'Alt+Tab'
      : 'Tab'
  );
  const copy = row.getByRole('button', { name: 'Copy React snippet' });
  await expect(copy).toBeFocused();
  await copy.press('Enter');
  await expect(copy).toHaveText('Selected');
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
    '<GenerativeUiSkeleton />'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  );
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
});

test('the gallery mounts only once, after the docs workspace hydrates', async ({
  page,
}) => {
  let resume!: () => void;
  const ready = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route('**/_next/static/**', async (route) => {
    if (route.request().resourceType() === 'script') await ready;
    await route.continue();
  });
  const loads: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === galleries.a2ui.entry)
      loads.push(request.url());
  });
  try {
    await page.goto(galleries.a2ui.path, {
      waitUntil: 'commit',
    });
    const preview = page.locator(
      '.website-workspace-fallback .docs-gallery-browser'
    );
    await expect(preview).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('iframe.docs-gallery-browser')).toHaveCount(0);
    expect(loads).toHaveLength(0);
  } finally {
    resume();
  }
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('[data-a2ui-id="root"]')).toHaveCount(1);
  expect(loads).toHaveLength(1);
});

for (const framework of ['angular', 'react']) {
  test(`A2UI gallery on ${framework} starts with native Basic views and loads Foundation on selection`, async ({
    page,
  }) => {
    const extensionRequests: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/a2ui-gallery/foundation'))
        extensionRequests.push(path);
    });
    await page.goto('/a2ui');
    const label = framework === 'angular' ? 'Angular' : 'React';
    const gallery = page.locator('#components');
    await gallery.getByRole('group', { name: 'Framework' }).getByRole('button', { name: label }).click();
    const tiles = gallery.locator('.pd-tile');
    const tile = (name: string) => tiles.filter({
      has: page.getByRole('heading', { name, exact: true }),
    });
    await expect(tiles).toHaveCount(galleries.a2ui.count);
    await expect(gallery.locator('iframe')).toHaveCount(0);
    expect(extensionRequests).toEqual([]);
    const field = tile('TextField');
    await field.getByRole('button', { name: 'View code for TextField' }).click();
    await expect(field.locator('.native.' + framework + ' [data-a2ui-id="root"]')).toHaveCount(1);
    const input = field
      .getByRole('group', { name: label + ' TextField' })
      .getByRole('textbox');
    await expect(input).toBeVisible();
    await input.fill('Taylor');
    await expect(field.getByRole('link', { name: 'TextField' })).toHaveAttribute(
      'href', galleries.a2ui.path + '#Basic/TextField'
    );
    await expect(field.locator('pre')).toContainText('"version": "1.0"');
    await expect(field.locator('pre')).toContainText('Alex Morgan');
    await field.getByRole('button', { name: label, exact: true }).click();
    await expect(field.locator('pre')).toContainText('@threadplane/' + framework + '/a2ui');
    await expect(field.getByRole('button', { name: 'Copy code' })).toBeVisible();
    await expect(input).toHaveValue('Taylor');
    await field.getByRole('button', { name: 'Close code for TextField' }).click();
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('Taylor');
    expect(extensionRequests).toEqual([]);
    await gallery.getByRole('button', { name: 'Reset', exact: true }).click();
    await field.scrollIntoViewIfNeeded();
    await expect(input).toHaveValue('Alex Morgan');
    await gallery.getByRole('button', { name: /Foundation.*Experimental/ }).click();
    await expect(tiles).toHaveCount(galleryCatalogs.foundation.length);
    expect(extensionRequests.some((path) => path.endsWith('.js'))).toBe(true);
    expect(extensionRequests.some((path) => path.endsWith('.css'))).toBe(true);
    const dialog = tile('Dialog');
    await dialog.getByRole('button', { name: 'View code for Dialog' }).click();
    await dialog.getByRole('button', { name: label, exact: true }).click();
    await expect(dialog.locator('pre')).toContainText('extension.catalogs');
    const group = dialog.getByRole('group', { name: label + ' Dialog' });
    await group.getByRole('button', { name: 'Review stay' }).click();
    await expect(page.getByRole('dialog')).toContainText('Lisbon');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await gallery.getByRole('button', { name: 'Basic', exact: true }).click();
    await expect(tiles).toHaveCount(galleries.a2ui.count);
    await field.scrollIntoViewIfNeeded();
    await expect(input).toHaveValue('Alex Morgan');
  });
}

for (const [library, gallery] of Object.entries(galleries)) {
  test(`gallery pairs fit narrow and wide screens in ${library}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(gallery.entry + '?compare');
    for (const count of library === 'a2ui'
      ? [gallery.count, 26]
      : [gallery.count]) {
      if (count !== gallery.count)
        await page.getByRole('button', { name: /Foundation/ }).click();
      const rows = page.locator('#list > section');
      await expect(rows).toHaveCount(count);
      const catalog = count === gallery.count ? library as GalleryLibrary : 'foundation';
      expect(await rows.evaluateAll(nodes => nodes.map(node => node.id)))
        .toEqual(galleryCatalogs[catalog].map(entry => entry.name));
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const theme = width === 320 ? 'dark' : 'light';
        if ((await page.locator('html').getAttribute('data-theme')) !== theme)
          await page.locator('#mode').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(() =>
            rows.evaluateAll((sections) =>
              sections.flatMap((section) => {
                const cells = Array.from(
                  section.querySelectorAll<HTMLElement>('.cell')
                );
                return cells.length !== 2 ||
                  cells.some((cell) => {
                    const view = cell.querySelector<HTMLElement>('.native');
                    return (
                      !view ||
                      !view.childElementCount ||
                      cell.scrollWidth > cell.clientWidth + 1 ||
                      view.scrollWidth > view.clientWidth + 1
                    );
                  })
                  ? [section.id]
                  : [];
              })
            )
          )
          .toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth)
        ).toBe(width);
      }
    }
    expect(errors).toEqual([]);
  });
}

test('gallery native controls keep their touch height and single-line inputs cannot resize', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const checkSelect = async (id: string, minimum: number) => {
    const selects = page.locator('#' + id + ' .native select');
    await expect(selects).toHaveCount(2);
    const shortest = () => selects.evaluateAll((nodes) =>
      Math.min(...nodes.map((node) => node.getBoundingClientRect().height))
    );
    expect(await shortest(), id).toBeGreaterThanOrEqual(minimum);
    // Mobile WebKit ignores min-height and vertical padding on native selects.
    // Exercise the fallback in the Chromium-only website suite as well.
    const reset = await page.addStyleTag({
      content: '#' + id + ' .native select { min-height: 0; padding-block: 0; }',
    });
    expect(await shortest(), id).toBeGreaterThanOrEqual(minimum);
    await reset.evaluate((style) => style.remove());
  };
  const checkInputs = async (id: string) => {
    const inputs = page.locator('#' + id + ' .native input');
    await expect(inputs).toHaveCount(2);
    for (const input of await inputs.all()) {
      await expect(input).toHaveCSS('resize', 'none');
    }
  };

  await page.goto(galleries.render.entry + '?compare');
  await checkSelect('Select', 44);
  await page.goto(galleries.a2ui.entry + '?compare');
  await checkInputs('DateTimeInput');
  await checkInputs('TextField');
  await page.getByRole('button', { name: /Foundation/ }).click();
  await checkSelect('OptionSelector', 40);
  await checkInputs('TextField');
  await checkInputs('Search');
});

test('A2UI gallery keeps paired text and connected controls aligned', async ({ page }) => {
  await page.goto(galleries.a2ui.entry + '?compare');
  for (const catalog of ['Basic', 'Foundation']) {
    if (catalog === 'Foundation') {
      await page.getByRole('button', { name: /Foundation/ }).click();
      await expect(page.locator('#SegmentedButton')).toBeVisible();
    }
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 551]) {
      await page.setViewportSize({ width, height: 800 });
      // Native inputs can silently lose their scoped styles in WebKit.
      const fields = catalog === 'Foundation'
        ? ['Datepicker', 'Timepicker']
        : ['DateTimeInput'];
      for (const id of ['Card', 'Text', 'TextField', 'Slider', ...fields]) {
        const views = page.locator('#' + id + ' .native');
        await expect(views).toHaveCount(2);
        const [a, b] = await views.evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().height)
        );
        expect(Math.abs(a - b), catalog + ' ' + id).toBeLessThanOrEqual(1);
      }
      if (catalog === 'Foundation') {
        for (const id of ['SegmentedButton', 'ButtonGroup']) {
          const controls = page.locator('#' + id + ' .native');
          await expect(controls).toHaveCount(2);
          for (const control of await controls.all()) {
            const tops = await control.locator('button').evaluateAll((buttons) =>
              buttons.map((button) => button.getBoundingClientRect().top)
            );
            expect(tops.length).toBeGreaterThan(1);
            expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  }
});

test('Chat gallery matches welcome motion and suggestion feedback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(galleries.chat.entry + '?compare#Welcome');
  const welcome = page.locator('#Welcome .tp-welcome');
  const beacon = () => welcome.locator('h2').evaluate((title) => {
    const style = getComputedStyle(title, '::before');
    return [style.animationDuration, style.animationIterationCount];
  });
  await expect(welcome).toHaveCSS('animation-duration', '0.25s');
  expect(await beacon()).toEqual(['2s', 'infinite']);

  for (const theme of ['light', 'dark']) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await page.locator('#mode').click();
    const buttons = page.locator('#WelcomeSuggestion .native button');
    await expect(buttons).toHaveCount(2);
    const colors = [];
    for (const button of await buttons.all()) {
      await button.hover();
      await page.mouse.down();
      try {
        await expect(button).toHaveCSS('transform', 'matrix(0.98, 0, 0, 0.98, 0, 0)');
        colors.push(await button.evaluate((node) => {
          const style = getComputedStyle(node);
          return [style.backgroundColor, style.borderTopColor];
        }));
      } finally {
        await page.mouse.up();
      }
    }
    expect(colors[1]).toEqual(colors[0]);
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(welcome).toHaveCSS('animation-name', 'none');
  expect(await beacon()).toEqual(['0s', '1']);
  const suggestion = page.locator('#WelcomeSuggestion .tp-welcome-suggestion');
  await suggestion.hover();
  await page.mouse.down();
  try {
    await expect(suggestion).toHaveCSS('transform', 'none');
  } finally {
    await page.mouse.up();
  }
});

test('Chat gallery aligns expanded trace text, errors and receipts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(galleries.chat.entry + '?compare#Trace');
  const picker = (name: string) =>
    page.locator('#' + name).getByRole('group', { name: 'Preview state' });
  await picker('Trace').getByRole('button', { name: 'Running' }).click();
  await picker('ToolCallCard').getByRole('button', { name: 'Error' }).click();
  await picker('ToolCalls').getByRole('button', { name: 'Error' }).click();
  const cards = page.locator('#SubagentCard .native');
  const toggles = cards.locator('button[aria-expanded], summary');
  await expect(toggles).toHaveCount(2);
  for (const toggle of await toggles.all()) await toggle.press('Enter');
  await expect(
    cards.getByText('The direct train to Porto takes 2 hours and 50 minutes.', {
      exact: true,
    }).filter({ visible: true })
  ).toHaveCount(2);
  await expect(page.locator('#Trace .native [aria-expanded="true"]')).toHaveCount(2);
  await expect(page.locator('#ToolCallCard .native dl:visible')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);

  const expectPair = async (id: string) => {
    const views = page.locator('#' + id + ' .native');
    await expect(views).toHaveCount(2);
    const heights = await views.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().height)
    );
    expect(heights[1], id).toBeCloseTo(heights[0], 1);
  };
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const id of ['Trace', 'SubagentCard', 'ToolCallCard', 'ToolCalls'])
      await expectPair(id);
    const activity = picker('ToolActivity');
    for (const state of ['Error', 'Receipt']) {
      if (width === 320 || state === 'Receipt')
        await activity.getByRole('button', { expanded: false }).click();
      await activity.getByRole('button', { name: state }).click();
      await expect(activity.getByRole('button', { name: state, pressed: true })).toBeVisible();
      const summaries = page.locator('#ToolActivity .native summary');
      await expect(summaries).toHaveCount(2);
      for (const summary of await summaries.all()) await summary.press('Enter');
      await expect(page.locator('#ToolActivity .native dl:visible')).toHaveCount(2);
      await expectPair('ToolActivity');
    }
  }
});

test('Chat gallery matches expanded subagent chevrons and pending tool clocks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(galleries.chat.entry + '?compare#ToolCallCard');
  await page.locator('#ToolCallCard').getByRole('button', { name: 'Pending' }).click();
  await page.mouse.move(0, 0);
  for (const [id, selector] of [
    ['ToolCallCard', '.tcc__pill svg, .tp-tool-activity__indicator svg'],
    ['SubagentCard', '.chat-trace__chevron, .tp-activity-chevron'],
  ]) {
    const views = page.locator('#' + id + ' .native');
    const toggles = views.locator('button[aria-expanded], summary');
    await expect(toggles).toHaveCount(2);
    const icons = views.locator(selector);
    await expect(icons).toHaveCount(2);
    for (const expanded of [false, true]) {
      if (expanded) {
        for (const toggle of await toggles.all()) await toggle.press('Enter');
        await expect(views.locator('[aria-expanded=true], details[open]')).toHaveCount(2);
      }
      const [angular, react] = await icons.evaluateAll((nodes) =>
        nodes.map((node) => ({
          color: getComputedStyle(node).color,
          path: node.querySelector('path')?.getAttribute('d'),
        }))
      );
      expect(angular.path, id).toBeTruthy();
      expect(react, id).toEqual(angular);
    }
  }
});

test('Chat gallery aligns the tool label, phase and activity marker', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(galleries.chat.entry + '?compare#ToolActivity');
  await page.locator('#ToolActivity').getByRole('button', { name: 'Running' }).click();
  await page.evaluate(() => document.fonts.ready);
  // Loading either library must leave the host page's motion policy intact.
  await page.addStyleTag({ content: 'body { transition-duration: 1s }' });
  await expect(page.locator('body')).toHaveCSS('transition-duration', '1s');
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const pills = page.locator('#ToolActivity .native summary');
    await expect(pills).toHaveCount(2);
    const geometry = await pills.evaluateAll((summaries) =>
      summaries.map((summary) => {
        const box = summary.getBoundingClientRect();
        const center = box.y + box.height / 2;
        const offsets = Array.from(
          summary.querySelectorAll('svg, .tp-activity-dot, .tp-tool-activity__label, .tp-tool-activity__phase'),
          (node) => {
            const rect = node.getBoundingClientRect();
            return Math.abs(rect.y + rect.height / 2 - center);
          }
        );
        // Matching flex centers alone can still put the glyphs on different pixels.
        const baselines = Array.from(
          summary.querySelectorAll('.tp-tool-activity__label, .tp-tool-activity__phase'),
          (label) => {
            const marker = document.createElement('span');
            marker.style.display = 'inline-block';
            label.append(marker);
            const baseline = marker.getBoundingClientRect().top;
            marker.remove();
            return baseline;
          }
        );
        return { offsets, baselines, center, height: box.height };
      })
    );
    for (const { offsets, baselines } of geometry) {
      expect(offsets).toHaveLength(4);
      expect(Math.max(...offsets)).toBeLessThan(0.1);
      expect(baselines[0]).toBeCloseTo(baselines[1], 1);
    }
    expect(geometry[0].height).toEqual(geometry[1].height);
    if (width === 1280) expect(geometry[0].center).toBeCloseTo(geometry[1].center, 1);
  }
});

test('the mobile docs shell switches galleries without carrying over the component hash', async ({ page }) => {
  await page.setViewportSize({ width: 551, height: 800 });
  await page.goto(galleries.render.path + '#BarChart');
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('#BarChart')).toBeInViewport();
  await expect(frame.locator('header .logo, header .context')).toHaveCount(0);
  await expect(frame.getByRole('button', { name: 'Browse components' })).toHaveCount(0);
  await expect(frame.getByRole('searchbox', { name: 'Find a component' })).toBeHidden();
  await browseDocsTrigger(page).click();
  const links = page.getByRole('group', { name: 'Component galleries' });
  await expect(links.locator('[aria-current="location"]')).toHaveText('BarChart');
  await expect(links.getByRole('link', { name: 'json-render' })).toHaveAttribute('aria-current', 'page');
  await links.getByRole('link', { name: 'Chat', exact: true }).click();
  await expect(page).toHaveURL(galleries.chat.path);
  await expect(frame.locator('#Chat')).toBeInViewport();
  await expect(frame.locator('#BarChart')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(galleries.render.path + '#BarChart');
  await expect(frame.locator('#BarChart')).toBeInViewport();
});

test('Chat gallery aligns list actions and selected option marks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(galleries.chat.entry + '?compare');
  await page.evaluate(() => document.fonts.ready);
  const size = await page.evaluate(() =>
    matchMedia('(hover: hover) and (pointer: fine)').matches ? 32 : 44
  );
  for (const id of ['ThreadList', 'ProjectList']) {
    const views = page.locator('#' + id + ' .native');
    await expect(views).toHaveCount(2);
    for (const view of await views.all()) {
      const action = view.getByRole('button', { name: /More actions/ }).first();
      await expect(action).toHaveCSS('width', size + 'px');
      await expect(action).toHaveCSS('height', size + 'px');
      await view.getByRole('button').first().press('Tab');
      await expect(action).toBeFocused();
      await expect(action).toHaveCSS('outline-style', 'solid');
      await expect(action).toHaveCSS('outline-offset', '2px');
    }
  }
  const triggers = page.locator('#Select .native button');
  await expect(triggers).toHaveCount(2);
  for (const trigger of await triggers.all()) {
    await trigger.click();
    const selected = page.getByRole('listbox').getByRole('option', { selected: true });
    await expect(selected.locator('svg')).toBeVisible();
    const offset = await selected.evaluate((option) => {
      const center = (node: Element | null) => {
        if (!node) throw new Error('Missing option mark or label');
        const rect = node.getBoundingClientRect();
        return rect.y + rect.height / 2;
      };
      return center(option.querySelector('svg')) - center(option.querySelector('span'));
    });
    expect(Math.abs(offset)).toBeLessThan(0.5);
    await page.keyboard.press('Escape');
  }
});

test('Chat gallery aligns assistant content and archive toggles in RTL', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(galleries.chat.entry + '?compare#ToolActivityGroup');
  await page.locator('html').evaluate((node) => node.setAttribute('dir', 'rtl'));
  const answers = page.locator('#ToolActivityGroup .trip-answer');
  await expect(answers).toHaveCount(2);
  const insets = await answers.evaluateAll((nodes) =>
    nodes.map((node) => {
      const host = node.closest('.native');
      if (!host) throw new Error('Missing gallery preview');
      return node.getBoundingClientRect().left - host.getBoundingClientRect().left;
    })
  );
  expect(insets[1]).toBeCloseTo(insets[0], 1);

  const toggles = page.locator('#ThreadSidebar').getByRole('button', { name: 'Archived' });
  await expect(toggles).toHaveCount(2);
  for (const toggle of await toggles.all()) {
    const arrow = toggle.locator('svg');
    await expect(arrow).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
    await toggle.click();
    await expect(arrow).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
  }
});

test('Chat gallery aligns wrapped timeline actions and the source count', async ({ page }) => {
  await page.goto(galleries.chat.entry + '?compare');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1280, 1131, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [selector, count] of [
      ['#TimelineSlider :is(.timeline-slider__btn, .tp-timeline__action)', 4],
      ['#Citations :is(.chat-citations__count, .tp-citations__count)', 1],
    ] as const) {
      const controls = page.locator(selector);
      await expect(controls).toHaveCount(count * 2);
      const boxes = await controls.evaluateAll((nodes) =>
        nodes.map((node) => {
          const origin = node.closest('.native')?.getBoundingClientRect();
          if (!origin) throw new Error('Missing gallery preview');
          const rect = node.getBoundingClientRect();
          return [rect.x - origin.x, rect.y - origin.y, rect.width, rect.height];
        })
      );
      for (let index = 0; index < count; index++) {
        boxes[index].forEach((value, axis) => {
          expect(Math.abs(value - boxes[index + count][axis])).toBeLessThan(0.5);
        });
      }
    }
  }
});

test('Chat gallery keeps the React popup above its launcher at small root sizes', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await page.goto(galleries.chat.entry + '?compare#ChatPopup');
  await page.addStyleTag({ content: 'html { font-size: 10px }' });
  const row = page.locator('#ChatPopup .react');
  await row.getByRole('button', { name: 'Open popup' }).click();
  const panel = row.getByRole('dialog');
  await expect(panel).toBeVisible();
  const bottom = await panel.evaluate((node) => node.getBoundingClientRect().bottom);
  const top = await row.locator('.tp-chat-popup__launcher').evaluate(
    (node) => node.getBoundingClientRect().top
  );
  expect(top - bottom).toBeGreaterThanOrEqual(8);
});

test('Chat gallery keeps links and citation initials legible in both themes', async ({
  page,
}) => {
  await page.goto(galleries.chat.entry + '?compare');
  const monograms = page.locator(
    '#Citations .chat-citations__fav--mono, #Citations .tp-citations__marker--web'
  );
  const links = page
    .locator('#Markdown')
    .getByRole('link', { name: 'Plan your visit' });
  await expect(monograms).toHaveCount(4);
  await expect(links).toHaveCount(2);
  for (const theme of ['light', 'dark']) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await page.locator('#mode').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const accent = theme === 'dark' ? 'rgb(255, 175, 0)' : 'rgb(21, 37, 62)';
    for (const link of await links.all()) {
      await expect(link).toHaveCSS('color', accent);
      await expect(link).toHaveCSS('text-decoration-line', 'underline');
    }
    for (const initial of await monograms.all()) {
      await expect(initial).toHaveCSS('color', 'rgb(255, 255, 255)');
    }
  }
});

test('gallery keyboard navigation returns focus and reaches the chosen example', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(galleries.chat.path);
  const frame = page.frameLocator(galleryBrowser);
  const search = page.getByRole('combobox', { name: /Search documentation/ });
  await expect(frame.locator('#Chat')).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('timeline');
  await search.press('Enter');
  await expect(page).toHaveURL(galleries.chat.path + '#Timeline');
  await expect(frame.locator('#Timeline')).toBeVisible();
  await frame.locator('pre').focus();
  await page.keyboard.press('Control+k');
  const docsSearch = page.getByRole('combobox', { name: /Search documentation/ });
  await expect(docsSearch).toBeFocused();
  await docsSearch.fill('json-render gallery');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(galleries.render.path);
  await expect(frame.locator('#Card')).toBeAttached();
});

test('Chat gallery opens at the conversation and supports keyboard search and deep links', async ({
  page,
}) => {
  await page.goto('/docs');
  await page
    .getByRole('link', { name: 'Browse the Chat component gallery' })
    .click();
  await expect(page).toHaveURL(/\/docs\/galleries\/chat$/);
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('#Chat')).toBeInViewport();
  await expect(frame.locator('.references a')).toHaveCount(1);
  await page.evaluate(() => { location.hash = 'Timeline'; });
  await expect(frame.locator('#Timeline')).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(galleries.chat.path);
  await expect(frame.locator('#Chat')).toBeInViewport();
  // The docs shell still owns keyboard focus before the first frame interaction.
  await page.keyboard.press('/');
  await expect(page.getByRole('combobox', { name: /Search documentation/ })).toBeFocused();
  await page.keyboard.type('message versions');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#MessageVersions$/);
  await page.reload();
  const versions = frame.locator('#MessageVersions');
  await expect(versions).toBeInViewport();
  await versions
    .locator('.angular')
    .getByRole('button', { name: 'Next version' })
    .click();
  await expect(versions.locator('.angular')).toContainText('walking tour');
  await expect(versions.locator('.react')).toHaveCount(0);
  await frame.getByRole('button', { name: 'Dark mode' }).click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 390, height: 810 });
  await browseDocsTrigger(page).click();
  await page.getByRole('button', { name: 'Featured', exact: true }).click();
  await page.getByRole('link', { name: 'ApprovalCard', exact: true }).click();
  await expect(page).toHaveURL(galleries.chat.path + '#ApprovalCard');
  await expect(frame.locator('#ApprovalCard')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390
  );
});

for (const framework of ['angular', 'react']) {
  test(`Chat gallery keeps threaded trace actions visible in ${framework}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(galleries.chat.entry + '?compare#ToolActivityGroup');
    const group = page.locator('#ToolActivityGroup .' + framework);
    const picker = page.locator('#ToolActivityGroup').getByRole('group', { name: 'Preview state' });
    const header = group
      .locator('summary')
      .filter({ hasText: 'Trip research' });
    const tool = group.locator('.tp-tool-activity__details > summary').last();
    const args = group.getByText('Arguments', { exact: true }).last();
    await expect(tool).toBeVisible();
    await expect(header).toHaveCSS('display', 'flex');
    await expect(tool).toHaveCSS('display', 'flex');
    await expect(args).toBeHidden();
    await tool.press('Enter');
    await expect(args).toBeVisible();
    await tool.press('Space');
    await expect(args).toBeHidden();
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.locator('#mode').click();
      await picker.getByRole('button', { name: 'Running' }).click();
      const dot = group.locator('.tp-activity-dot:visible');
      await expect(dot).toHaveCount(1);
      await expect(dot).toHaveCSS('width', '14px');
      await expect(dot).toHaveCSS('animation-name', 'none');
      await header.press('Enter');
      await expect(tool).toBeHidden();
      await expect(header.locator('.tp-activity-dot')).toBeVisible();
      await group.getByRole('button', { name: 'Stop' }).click();
      const stopped = picker.getByRole('button', { name: 'Stopped', pressed: true, expanded: false });
      await expect(stopped).toBeFocused();
      await stopped.press('Enter');
      const pending = picker.getByRole('button', { name: 'Pending' });
      await expect(pending).toBeFocused();
      await pending.press('Escape');
      await expect(stopped).toBeFocused();
      await stopped.click();
      await picker.getByRole('button', { name: 'Error' }).click();
      await header.press('Space');
      await expect(tool).toBeHidden();
      await group.getByRole('button', { name: 'Retry' }).click();
      await expect(picker.getByRole('button', { name: 'Complete', pressed: true })).toBeFocused();
      await picker.getByRole('button', { name: 'More' }).click();
      await picker.getByRole('button', { name: 'Receipt' }).click();
      await header.press('Enter');
      await expect(
        group.getByText('Two seats held.', { exact: true })
      ).toBeVisible();
      expect(
        await group.evaluate((el) => el.scrollWidth <= el.clientWidth)
      ).toBe(true);
    }
  });

  test(`Chat gallery renames conversations and projects in ${framework}`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare');
    for (const name of ['ThreadList', 'ProjectList']) {
      const list = page.locator('#' + name + ' .' + framework);
      await list.scrollIntoViewIfNeeded();
      const start = async () => {
        const trigger = list
          .getByRole('button', { name: /More actions/ })
          .first();
        await trigger.press('Enter');
        await expect(
          page.getByRole('menuitem', { name: /Rename/ })
        ).toBeFocused();
        await page.keyboard.press('Enter');
      };
      const input = list.getByRole('textbox');
      await start();
      await expect(input).toBeFocused();
      const previous = await input.inputValue();
      await input.fill('Discard this edit');
      await input.press('Escape');
      await expect(input).toBeHidden();
      await start();
      await expect(input).toHaveValue(previous);
      await input.fill('Porto by train');
      await input.press('Enter');
      await expect(list).toContainText('Porto by train');
      const other = framework === 'angular' ? 'react' : 'angular';
      await expect(page.locator('#' + name + ' .' + other)).not.toContainText(
        'Porto by train'
      );
    }
  });

  test(`Chat gallery inspects a conversation with the keyboard in ${framework}`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare#ChatDebug');
    const trigger = page
      .locator('#ChatDebug .' + framework)
      .getByRole('button', { name: 'Inspect conversation' });
    await trigger.click();
    const tabs = page.getByRole('tablist', { name: 'Debug views' });
    const timeline = tabs.getByRole('tab', { name: 'Timeline' });
    await expect(timeline).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.getByRole('tab').first()).toHaveText('Timeline');
    await timeline.press('ArrowRight');
    await expect(
      tabs.getByRole('tab', { name: 'State', selected: true })
    ).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'State' })).toBeVisible();
    await page.keyboard.press('Home');
    await expect(tabs.getByRole('tab').first()).toBeFocused();
    const panel = page.getByRole('region').filter({ has: tabs });
    await panel.getByRole('button', { name: /^Close( debug panel)?$/ }).click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  });

  test(`Chat gallery restores focus after closing panels in ${framework}`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare');
    for (const name of ['ChatPopup', 'ChatSidebar', 'LauncherButton']) {
      const row = page.locator('#' + name + ' .' + framework);
      const trigger = row.getByRole('button').first();
      await trigger.press('Enter');
      const close = row.getByRole('button', { name: 'Close chat' });
      await expect(close).toBeFocused();
      await close.press('Enter');
      await expect(close).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  });

  test(`gallery controls work independently in ${framework}`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare');
    const view = (name: string) => page.locator('#' + name + ' .' + framework);
    await expect(
      view('Chat').getByRole('region', {
        name:
          framework === 'angular'
            ? 'Angular conversation'
            : 'React conversation',
      })
    ).toBeVisible();
    await expect(
      view('ChatMessage').locator('[role="user"], [role="assistant"]')
    ).toHaveCount(0);
    await expect(
      view('CitationCard').getByRole('link', { name: /Visit Lisboa/ })
    ).toBeVisible();
    await expect(view('Markdown').getByRole('table')).toContainText('€32');
    await view('A2uiMessageSurfaces')
      .getByRole('button', { name: 'Choose this train' })
      .click();
    await expect(page.locator('#toast')).toHaveText(
      (framework === 'angular' ? 'Angular' : 'React') +
        ' · 09:30 train selected'
    );
    await expect(view('ToolViews')).toContainText('Found a direct train');
    await expect(view('GenerativeUi')).toContainText('Lisbon → Porto');
    await expect(view('ApprovalRecord')).toContainText('Approved');
    for (const name of ['Chat', 'MessageActions']) {
      const rating = view(name).getByRole('button', {
        name: /Thumbs up|Good response/,
      });
      await rating.click();
      await expect(rating).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#toast')).toContainText('Rated up');
      await rating.click();
      await expect(rating).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#toast')).toContainText('Rating cleared');
    }
    const checkpoint = view('Timeline').getByRole('button', {
      name: /Checked seats/,
    });
    await checkpoint.click();
    await expect(checkpoint).toHaveAttribute('aria-current', 'true');
    await page.goto(galleries.a2ui.entry + '?compare');
    await page.getByRole('button', { name: /Foundation/ }).click();
    const favorite = view('IconButton').getByRole('button');
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'false');
  });

  test(`Chat gallery reviews interrupts and opens dialogs in ${framework}`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare#InterruptPanel');
    const panel = page.locator('#InterruptPanel .' + framework);
    await expect(panel).toContainText('Agent paused');
    const reference =
      framework === 'angular' ? 'ChatInterruptPanelComponent' : 'ApprovalCard';
    await expect(
      page.locator(`#InterruptPanel .references a[href*="/${framework}/"]`)
    ).toHaveAttribute('href', `/docs/api/${framework}/chat/${reference}`);
    await panel.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(panel.getByRole('textbox')).toHaveValue(/09:30/);
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await panel.getByRole('button', { name: 'Respond' }).click();
    const reply = panel.getByRole('textbox');
    await expect(reply).toHaveValue('');
    await reply.fill('Try a later train.');
    await panel.getByRole('button', { name: 'Send' }).click();
    await expect(panel).toContainText('Response sent in this preview.');
    await page
      .locator('#ApprovalDialog .' + framework)
      .getByRole('button', { name: 'Review itinerary' })
      .click();
    const approval = page.getByRole('dialog');
    await expect(approval).toContainText('Lisbon');
    // Simulate the available height with an on-screen keyboard open.
    const viewport = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    await page.setViewportSize({ width: 360, height: 152 });
    const body = approval.locator('[class$="approval-card__body"]');
    const visibleLines = await body.evaluate((element) => {
      const style = getComputedStyle(element);
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      return (element.clientHeight - padding) / parseFloat(style.lineHeight);
    });
    expect(visibleLines).toBeGreaterThanOrEqual(0.95);
    await page.setViewportSize(viewport);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('#toast')).toHaveText(
      (framework === 'angular' ? 'Angular' : 'React') + ' · Save canceled'
    );
    await page
      .locator('#HistorySearchPalette .' + framework)
      .getByRole('button', { name: 'Search conversations' })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('A weekend in Lisbon');
    await page.keyboard.type('Porto');
    await expect(dialog).not.toContainText('A weekend in Lisbon');
    await expect(dialog).toContainText('Trains to Porto');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test(`Chat gallery navigation works on mobile in ${framework}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 810 });
    await page.goto(galleries.chat.entry + '?compare#ThreadSidebar');
    const sidebar = page.locator('#ThreadSidebar .' + framework);
    const pinned = sidebar.getByRole('button', { name: 'A weekend in Lisbon', exact: true });
    const gap = await pinned.evaluate((button) => {
      const pin = button.querySelector('svg');
      const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (pin && text.nextNode()) {
        const label = text.currentNode.textContent ?? '';
        const start = label.indexOf('A weekend in Lisbon');
        if (start < 0) continue;
        const range = document.createRange();
        range.setStart(text.currentNode, start);
        range.setEnd(text.currentNode, label.length);
        return range.getBoundingClientRect().left - pin.getBoundingClientRect().right;
      }
      throw new Error('Missing pin or thread title');
    });
    expect(gap).toBeCloseTo(7, 1);
    await sidebar.getByRole('button', { name: 'Archived' }).click();
    await expect(sidebar).toContainText('An afternoon in Belém');
    const drawer = page.locator('#ChatSidenav .' + framework);
    await drawer.getByRole('button', { name: 'Open conversations' }).click();
    await drawer.getByText('Trains to Porto', { exact: true }).click();
    await expect(
      drawer.getByRole('button', { name: 'Open conversations' })
    ).toBeVisible();
    const menu = page.locator('#OverflowMenu .' + framework);
    await menu.getByRole('button', { name: 'Thread actions' }).click();
    await page.getByText('Pin conversation', { exact: true }).click();
    await expect(
      page.getByText('Pin conversation', { exact: true })
    ).toBeHidden();
  });

  test(`Chat gallery in ${framework} streams replies and resets examples`, async ({
    page,
  }) => {
    await page.goto(galleries.chat.entry + '?compare');
    const label = framework === 'angular' ? 'Angular' : 'React';
    const frame = page;
    const chat = frame.locator('#Chat .' + framework);
    await expect(frame.locator('#MessageList .' + framework)).toContainText(
      'Alfama'
    );
    await expect(frame.locator('#list > section .' + framework)).toHaveCount(
      galleries.chat.count
    );
    await expect(frame.locator('.native.' + framework)).toHaveCount(galleries.chat.count);
    await expect(frame.locator('#Chat').getByRole('link', { name: label + ' Chat API' })).toBeVisible();
    const box = chat.getByRole('textbox');
    await box.fill('What about the afternoon?');
    await box.press('Enter');
    await expect(chat).toContainText('pastel de nata');
    const approval = frame.locator('#ApprovalCard .' + framework);
    await approval.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(approval).toContainText('Saved in this preview');
    await frame
      .locator('#ConfirmDialog .' + framework)
      .getByRole('button', { name: 'Archive thread' })
      .click();
    const confirmation = frame.getByRole(
      framework === 'react' ? 'alertdialog' : 'dialog'
    );
    await expect(confirmation).toContainText('Archive thread?');
    await page.keyboard.press('Escape');
    await expect(confirmation).toBeHidden();
    await frame.getByRole('button', { name: 'Reset examples' }).click();
    await expect(
      approval.getByRole('button', { name: 'Save', exact: true })
    ).toBeVisible();
    await expect(chat).not.toContainText('pastel de nata');
  });
}

test('json-render opens a shared spec from the docs and links to individual examples on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/docs');
  await page.getByRole('link', { name: 'Browse the json-render component gallery' }).click();
  await expect(page).toHaveURL(/\/docs\/galleries\/json-render$/);
  const frame = page.frameLocator(galleryBrowser);
  await expect(frame.locator('.native')).toHaveCount(1);
  await expect(frame.locator('#Card pre')).toHaveCount(1);
  await frame.getByRole('button', { name: 'Shared JSON' }).click();
  expect(JSON.parse(await frame.locator('#Card pre').last().innerText())).toMatchObject({
    root: 'stay',
    elements: { price: { props: { value: { $computed: 'totalPrice' } } } },
    state: { nights: 3 },
  });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 360, height: 810 });
  await browseDocsTrigger(page).click();
  await page.getByRole('link', { name: 'BarChart', exact: true }).click();
  await expect(page).toHaveURL(/#BarChart$/);
  await page.reload();
  await expect(frame.locator('#BarChart')).toBeInViewport();
  await frame.getByRole('button', { name: 'Dark mode' }).click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

for (const framework of ['angular', 'react']) {
  test(`json-render in ${framework} binds values, repeats tasks and runs local actions`, async ({ page }) => {
    await page.goto(galleries.render.entry + '?compare');
    const frame = page;
    const view = (name: string) => frame.locator('#' + name + ' .' + framework);
    await expect(frame.locator('.native.' + framework)).toHaveCount(galleries.render.count, { timeout: 15000 });
    await expect(view('PendingFallback').getByRole('status')).toHaveCount(1);
    await expect(frame.locator('#list > section:not(#PendingFallback)').getByText('Building UI…')).toHaveCount(0);
    await expect(view('Card')).toContainText('€540');
    await view('Card').getByRole('button', { name: 'Increase Nights' }).click();
    await expect(view('Card')).toContainText('€720');
    await view('BarChart').getByRole('button', { name: 'Wed €48' }).click();
    await expect(view('BarChart')).toContainText('Wed · €48');
    const task = view('Task').getByRole('checkbox', { name: 'Check in online' });
    await task.check();
    await expect(view('Task').getByRole('checkbox', { checked: true })).toHaveCount(2);
    await view('TextField').getByRole('textbox').fill('Sam');
    await expect(view('TextField')).toContainText('Welcome, Sam!');
    await view('Checkbox').getByRole('checkbox').uncheck();
    await expect(view('Checkbox')).not.toContainText('courtyard');
    await view('Button').getByRole('button', { name: 'Save trip' }).click();
    await expect(view('Button').getByRole('button', { name: 'Trip saved' })).toBeDisabled();
    await view('PendingFallback').getByRole('button', { name: 'Load fare' }).click();
    await expect(view('PendingFallback')).toContainText('€32');
    await frame.getByRole('button', { name: 'Reset examples' }).click();
    await expect(view('PendingFallback').getByRole('status')).toBeVisible();
    await expect(view('Card')).toContainText('€540');
    await expect(task).not.toBeChecked();
    await expect(view('Button').getByRole('button', { name: 'Save trip' })).toBeEnabled();
  });
}

test.describe('Docs search', () => {
  test('Cmd+K opens the search modal', async ({ page, browserName }) => {
    await page.goto('/docs/angular/langgraph/getting-started/introduction');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true'
    );
    // Mac uses Meta; other platforms emulate the same shortcut via keydown.
    const modifier = browserName === 'webkit' ? 'Meta' : 'Control';
    await page.keyboard.press(`${modifier}+KeyK`);
    // The modal mounts somewhere — assert by visible input role with placeholder text.
    await expect(page.locator('input[placeholder*="Search"], input[type="search"]').first()).toBeVisible({ timeout: 3000 });
  });

  test('matches docs pages when query omits small connector words', async ({ page, browserName }) => {
    await page.goto('/docs/angular/langgraph/getting-started/introduction');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true'
    );
    const modifier = browserName === 'webkit' ? 'Meta' : 'Control';
    await page.keyboard.press(`${modifier}+KeyK`);

    const searchInput = page.locator('input[placeholder*="Search"], input[type="search"]').first();
    await searchInput.fill('choosing adapter');

    // Search results are role="option" inside the listbox (a11y pass, #865) —
    // an explicit ARIA role overrides the implicit button role.
    await expect(page.getByRole('option', { name: /Choosing an adapter/i })).toBeVisible();
    await expect(page.getByText('No results found')).toHaveCount(0);
  });
});

test.describe('Retired telemetry docs library', () => {
  for (const route of [
    '/docs/telemetry',
    '/docs/telemetry/getting-started/introduction',
    '/api/markdown/telemetry',
    '/api/markdown/telemetry/getting-started/introduction',
  ]) {
    test(`redirects ${route} to the canonical policy`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/privacy$/u);
      await expect(
        page.getByRole('heading', { level: 1, name: /privacy/i })
      ).toBeVisible();
    });
  }
});
