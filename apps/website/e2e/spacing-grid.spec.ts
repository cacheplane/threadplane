import { expect, test, type Page } from './fixtures/website-test';
import {
  docsEntryGridRoutes,
  editorialRoutes,
  expectGrid,
  footerWidths,
  gridCoverage,
  libraryRoutes,
  responsiveWidths,
  solutionRoutes,
} from './fixtures/spacing-grid';
import { frameworkControl } from './fixtures/framework-controls';

for (const route of [
  '/blog/build-a-streaming-chat-ui-in-angular-with-langgraph',
  '/docs/angular/langgraph/guides/streaming',
]) {
  test(`heading links stay inside the reading edge on ${route}`, async ({ page }) => {
    await page.goto(route);
    const anchor = page.locator('.docs-prose h2 .heading-anchor').first();
    for (const width of [769, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await anchor.focus();
      await expect(anchor).toBeInViewport({ ratio: 1 });
    }
  });
}

test('API filters leave room for the search hint and package name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/docs/api/angular/chat');
  const workspace = page.locator('[data-workspace-shell]');
  await expect(workspace).toHaveAttribute('data-hydrated', 'true');
  const filters = workspace.locator('.api-reference-filters:visible');
  const input = filters.locator('input');
  await expect(input).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await input.evaluate((field: HTMLInputElement) => {
    const style = getComputedStyle(field);
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('Cannot measure the search hint');
    context.font = style.font;
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    return field.clientWidth - padding - context.measureText(field.placeholder).width;
  })).toBeGreaterThanOrEqual(0);
  for (const width of [768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const triggers = filters.locator('.docs-select-trigger');
    await expect(triggers).toHaveCount(3);
    for (const trigger of await triggers.all()) {
      await expect(trigger).toHaveCSS('height', '44px');
    }
  }
});

const edgeWidths = [375, 768, 1024, 1440, 1920];
const pricingWidths = [768, 1024, 1440];

async function openGridPage(page: Page, route: string, width: number) {
  const response = await page.goto(route);
  expect(response?.status(), route).toBe(200);
  if (route === '/pricing' && [320, 375, 768].includes(width)) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `pricing at ${width}px`).toBeLessThanOrEqual(1);
  }
}

for (const width of edgeWidths) {
  test(`shared page edges and controls align at ${width}px`, gridCoverage(['/'], width), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openGridPage(page, '/', width);
    await page.evaluate(() => document.fonts.ready);
    await expectGrid(page, '/', width);
    const edges = await page.evaluate(() => {
      const content = document.querySelector('main [data-ui="container"]');
      const footer = document.querySelector('.footer-root > div');
      if (!content || !footer) throw new Error('Missing page containers');
      const edge = (e: Element) => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        return { left: r.left + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.paddingRight) };
      };
      return { content: edge(content), footer: edge(footer) };
    });
    expect(Math.abs(edges.footer.left - edges.content.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(edges.footer.right - edges.content.right)).toBeLessThanOrEqual(1);

    await page.goto('/docs/angular/langgraph/guides/streaming');
    const picker = await frameworkControl(page);
    await expect(picker).toBeVisible();
    const library = page.locator('.docs-sidebar-library:not(.docs-framework-dropdown) .docs-sidebar-lib-trigger:visible');
    // Phones list libraries as drill-down rows in the Browse menu, which has no
    // library dropdown trigger; the picker (opened above) is still checked.
    for (const control of width < 768 ? [picker] : [picker, library]) {
      await expect(control).toHaveCSS('min-height', '44px');
      const bounds = await control.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.height).toBeLessThan(45);
    }
    await expect(page.locator('.website-workspace-frontend')).toHaveCount(0);
    if (width < 1024) await page.keyboard.press('Escape');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-workspace-navigation-layout', 'toolbar');
    await expect(page.locator('[data-control-plane-rail]')).toHaveCount(0);
    const toolbar = page.locator('[data-workspace-toolbar]');
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toHaveCSS('padding-left', width < 768 ? '16px' : width < 1024 ? '24px' : '32px');
    for (const mode of await toolbar.locator('[data-workspace-toolbar-mode]').all()) {
      await expect(mode).toHaveCSS('min-height', width < 768 ? '56px' : '36px');
    }
    if (width >= 1024) {
      const search = page.locator('.docs-control-plane-search-trigger');
      await expect(search).toBeVisible();
      await expect(search).toHaveCSS('min-height', '44px');
      await expect(search).toHaveCSS('padding-left', '12px');
    }
  });
}

for (const width of [375, 1440]) {
  test(`examples use the docs top spacing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/docs/examples');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.locator('.docs-examples:visible')).toHaveCSS('padding-top', width < 768 ? '16px' : '24px');
  });
}

test('generated API mode uses the same article padding as its reading view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/docs/angular/langgraph/guides/streaming');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const reading = page.locator('.docs-article-layout article');
  await expect(reading).toBeVisible();
  await expect(reading).toHaveCSS('padding-top', '24px');
  await expect(reading).toHaveCSS('padding-left', '32px');
  await page.goto('/docs/angular/langgraph/guides/streaming?mode=api');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const mode = page.getByRole('region', { name: 'API workspace panel', exact: true });
  await expect(mode).toBeVisible();
  const article = mode.locator('.api-reference-page');
  await expect(article.getByRole('heading', { name: 'API reference', exact: true })).toBeVisible();
  await expect(article).toHaveCSS('padding-top', '24px');
  await expect(article).toHaveCSS('padding-left', '32px');
});

for (const width of pricingWidths) {
  test(`pricing service bands line up at ${width}px`, gridCoverage(['/pricing'], width), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openGridPage(page, '/pricing', width);
    await page.evaluate(() => document.fonts.ready);
    await expectGrid(page, '/pricing', width);
    const bands = await page.locator('.pricing-service-card').evaluateAll(cards => {
      const top = cards[0].getBoundingClientRect().top;
      return cards.filter(card => Math.abs(card.getBoundingClientRect().top - top) < 1).map(card =>
        ['.pricing-service-promise', '.pricing-service-description', 'ul', '.pricing-service-action']
          .map(selector => card.querySelector(selector)?.getBoundingClientRect().top ?? 0)
      );
    });
    expect(bands.length).toBeGreaterThan(1);
    for (const band of bands.slice(1)) {
      for (let i = 0; i < band.length; i++) expect(Math.abs(band[i] - bands[0][i])).toBeLessThanOrEqual(1);
    }
  });
}

test('discovery page actions line up on phones and across desktop columns', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/angular');
  const actions = page.locator('.discovery-lead > div > .workflow-actions').first();
  await expect(actions).toBeVisible();
  expect(await actions.evaluate(row =>
    [...row.children].every(button => button.clientWidth >= row.clientWidth - 2)
  )).toBe(true);

  await page.evaluate(() => document.fonts.ready);
  for (const width of [821, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const links = page.locator('.discovery-steps a');
    await expect(links).toHaveCount(3);
    const tops = await links.evaluateAll(rows => rows.map(row => row.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
  }
});

test('long generated API names stay inside their article on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  for (const path of [
    '/docs/api/angular/provideAgentClientOptions',
    '/docs/api/angular/render/defineAngularRegistry',
    '/docs/api/langgraph/createLangGraphThreadDirectory',
  ]) {
    await page.goto(path);
    const name = page.locator('.api-reference-detail > h1').first();
    await expect(name).toBeVisible();
    await expect(name).toHaveText(path.slice(path.lastIndexOf('/') + 1));
    const bounds = await name.evaluate(el => {
      const header = el.closest('.api-reference-detail');
      if (!header) throw new Error('Missing API article');
      const parent = header.getBoundingClientRect();
      return [...header.querySelectorAll(':scope > h1, :scope > .api-reference-meta')].map(child => {
        const r = child.getBoundingClientRect();
        return { left: r.left - parent.left, right: r.right - parent.right };
      });
    });
    for (const child of bounds) {
      expect(child.left, path).toBeGreaterThanOrEqual(0);
      expect(child.right, path).toBeLessThanOrEqual(1);
    }
  }
});

for (const route of ['/docs/angular/chat/getting-started/quickstart', '/docs/api/angular/injectAgent']) {
  test(`code copy buttons sit inside their code block on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(route);
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    const block = page.locator('.mdx-pre-wrap').first();
    await expect(block).toBeVisible();
    const offsets = await block.evaluate(el => {
      const pre = el.querySelector('pre')?.getBoundingClientRect();
      const button = el.querySelector('button')?.getBoundingClientRect();
      if (!pre || !button) throw new Error('Missing code/copy button');
      return { top: button.top - pre.top, right: pre.right - button.right, bottom: pre.bottom - button.bottom };
    });
    expect(offsets.top).toBe(8);
    expect(offsets.right).toBe(8);
    expect(offsets.bottom).toBeGreaterThanOrEqual(0);
  });
}

// Grid audit uses authored/computed values, not used auto margins. A centred
// fluid column can start at a fractional pixel without violating its spacing.
const sharedVisits = [
  { routes: [...libraryRoutes, ...solutionRoutes, ...editorialRoutes, ...docsEntryGridRoutes], widths: responsiveWidths },
  { routes: ['/'], widths: edgeWidths },
  { routes: ['/pricing'], widths: pricingWidths },
  { routes: ['/privacy'], widths: footerWidths },
];
const ROUTES = [
  '/', '/docs', ...libraryRoutes, '/pricing',
  ...solutionRoutes, '/about', '/contact', '/privacy',
  '/pilot-to-prod', '/blog', '/blog/threadplane-0-3-0', '/blog/traces-vs-raw-message-history', '/blog/threadplane-0-4-0',
  '/docs/angular/chat/getting-started/quickstart', '/docs/api/angular/injectAgent', '/docs/api', '/docs/api/react',
  '/docs/angular/langgraph/guides/streaming?mode=api',
  '/docs/angular/langgraph/guides/streaming?mode=code',
  '/docs/react/langgraph/guides/streaming',
];

const ARTICLES = [
  // Batch 1 (Approvals)
  '/blog/when-should-an-agent-ask-a-human', '/blog/react-ag-ui-approvals', '/blog/agent-ui-beyond-chat',
  // Batch 2 (Runtimes)
  '/blog/we-measured-the-runtime-swap', '/blog/what-changes-when-the-runtime-changes',
  '/blog/why-do-agent-ui-libraries-require-a-runtime',
  // Batch 3 (Tutorials)
  '/blog/build-an-aws-strands-agent-ui-in-angular-with-ag-ui',
  '/blog/angular-chat-app-tutorial-with-ag-ui',
  '/blog/angular-chat-app-tutorial-with-langchain-langgraph',
  // Batch 4 (Concepts)
  '/blog/what-is-a-threadplane', '/blog/durable-agent-interfaces',
  '/blog/one-agent-backend-two-frontends', '/blog/react-langgraph-agent-ui',
  // Batch 5: Contracts and APIs
  '/blog/json-render-vs-a2ui-choosing', '/blog/what-inject-agent-returns', '/blog/ag-ui-vs-webmcp',
  // Batch 6: production and testing posts
  '/blog/storage-for-reinforcement-learning',
  '/blog/agentic-ui-in-angular-production-patterns',
  '/blog/langgraph-subgraphs-when-to-split',
  '/blog/what-fixture-replay-cant-catch',
  '/blog/debugging-angular-agent-ui-ag-ui-devtools',
  // Batch 7 (Releases and trust); /blog/threadplane-0-3-0 is listed above
  '/blog/threadplane-0-1-0', '/blog/threadplane-earns-grade-a-hvtrust',
  // Batch 8 (Foundations)
  '/blog/build-a-streaming-chat-ui-in-angular-with-langgraph',
  '/blog/build-fullstack-agentic-angular-apps-using-ag-ui',
  '/blog/human-in-the-loop-langgraph-agents-in-angular',
  '/blog/human-in-the-loop-ag-ui-agents-in-angular',
];

// Bound the cost of a retry without dropping any route/viewport pairs.
const groups = { core: ROUTES, articles: ARTICLES };
const routes = Object.values(groups).flat();
if (new Set(routes).size !== routes.length || routes.length < 55) {
  throw new Error('Grid coverage requires at least 55 distinct routes without duplicates');
}
const widths = [320, 375, 768, 1024, 1440, 1920];
const checks = Object.entries(groups).flatMap(([group, paths]) =>
  widths.map(width => ({
    group,
    width,
    paths: paths.filter(route => !sharedVisits.some(visit =>
      visit.widths.includes(width) && visit.routes.includes(route)
    )),
  }))
);

for (const { group, paths, width } of checks) {
  test(`page families use grid spacing without page overflow at ${width}px (${group})`, gridCoverage(paths, width), async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    for (const route of paths) {
      await openGridPage(page, route, width);
      if (route.startsWith('/docs/')) {
        await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
      }
      if (libraryRoutes.includes(route)) {
        await expect(page.locator('.pd-deck')).toBeVisible();
        await expect(page.locator('.pd-tile').first()).toBeAttached();
      }
      await page.evaluate(() => document.fonts.ready);
      if (route === '/docs/api') {
        const filterToggle = page.locator('.api-reference-filters').getByRole('button', { name: /^Filters/ });
        if (await filterToggle.isVisible()) await filterToggle.click();
        const filters = page.locator('.api-reference-filters input, .api-reference-filters .docs-select-trigger');
        await expect(filters).toHaveCount(4);
        for (const control of await filters.all()) {
          await expect(control).toHaveCSS('height', '44px');
        }
      }
      await expectGrid(page, route, width);
    }
  });
}

test.describe('code blocks on a touch screen', () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  for (const route of ['/docs/api/angular/injectAgent', '/docs/angular/chat/getting-started/installation']) {
    test(`the Copy button sits beside the code, not over it, on ${route}`, async ({ page }) => {
      await page.goto(route);
      const block = page.locator('.docs-workspace-article .mdx-pre-wrap').first();
      const copy = block.locator('.mdx-pre-copy');
      await expect(copy).toBeVisible();
      await expect(copy).toHaveCSS('margin-right', '4px');
      await expect(block.locator('pre')).toHaveCSS('padding-right', '8px');
      // A development render can replace the block while it streams in, so
      // both boxes are read in one pass and the whole check is retried.
      await expect(async () => {
        const boxes = await block.evaluate((element) => {
          const rect = (selector: string) => {
            const box = element.querySelector(selector)?.getBoundingClientRect();
            return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
          };
          return { copy: rect('.mdx-pre-copy'), code: rect('pre') };
        });
        const { copy: copyBox, code: codeBox } = boxes;
        if (!copyBox || !codeBox) throw new Error('Missing code block boxes');
        expect(codeBox.width).toBeGreaterThan(0);
        expect(copyBox.width).toBeCloseTo(44, 0);
        expect(copyBox.height).toBeCloseTo(44, 0);
        const overlaps =
          copyBox.x < codeBox.x + codeBox.width &&
          copyBox.x + copyBox.width > codeBox.x &&
          copyBox.y < codeBox.y + codeBox.height &&
          copyBox.y + copyBox.height > codeBox.y;
        expect(overlaps).toBe(false);
      }).toPass({ timeout: 15_000 });
    });
  }
});
