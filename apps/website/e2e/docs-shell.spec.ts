import { test, expect } from './fixtures/website-test';
import { browseDocsTrigger } from './fixtures/workspace-controls';

const ARTICLE = '/docs/angular/langgraph/getting-started/introduction';
const TOOLS = 'Page and workspace tools';
const PAGE_ACTION_LABELS = [
  'On this page',
  'Copy page as Markdown',
  'Open in ChatGPT',
  'View as Markdown',
  'Edit on GitHub',
];

/** Entry animations (sheet 200ms, Browse frame 250ms) move boxes; measure after they finish. */
async function expectAnimationsSettled(page: import('@playwright/test').Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

async function expectWorkspaceReady(page: import('@playwright/test').Page) {
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true',
  );
}

/**
 * The docs shell is one reading pane: a sticky control plane on the left, one
 * prose column, and a sticky TOC rail on the right. These guard the parts of
 * that whose failure mode is silence — a rail that stops tracking, a column
 * that stops sharing its measure — and which jsdom cannot see.
 */

test.describe('DocsTOC rail', () => {
  test('tracks the reading position on a hard load', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);
    // In development the article streams after the shell hydrates.
    await expect(page.locator('article #connect-with-angular')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'On this page', exact: true })).toBeVisible();
    await expect(page.locator('.docs-toc-link').first()).toBeVisible();

    // Nothing is active at the top: the first heading is below the reading line.
    await expect(page.locator('.docs-toc-link[data-active]')).toHaveCount(0);

    // The reading line lands a heading as "active" once its top crosses
    // scrollRoot.top + scrollRoot.clientHeight * 0.25 (see DocsTOC.tsx). A
    // hard-coded `scrollTop: 4000` broke the last time this page's content
    // grew (a callout pushed everything below it further down the article),
    // so compute the scroll offset that puts a specific heading right at
    // that line instead of relying on a pixel constant that content edits
    // keep invalidating.
    const targetHeadingId = 'connect-with-angular';
    const articleScroller = page.locator('.docs-workspace-article');
    const scrollTop = await articleScroller.evaluate((scrollRoot, headingId) => {
      const heading = document.getElementById(headingId);
      if (!heading) throw new Error(`missing heading #${headingId}`);
      // Heading's distance from the top of the scroller's content, i.e.
      // where its rect top would be if scrollTop were 0.
      const headingTopAtZero =
        heading.getBoundingClientRect().top -
        scrollRoot.getBoundingClientRect().top +
        scrollRoot.scrollTop;
      const line = scrollRoot.clientHeight * 0.25;
      // A couple of extra pixels so the heading's top is unambiguously at
      // or above the line, matching DocsTOC's `<=` comparison.
      return Math.max(0, Math.round(headingTopAtZero - line + 2));
    }, targetHeadingId);
    await articleScroller.evaluate(
      (element, top) => element.scrollTo({ top, behavior: 'instant' }),
      scrollTop,
    );
    await expect
      .poll(() =>
        page
          .locator('.docs-toc-link[data-active]')
          .evaluateAll((els) => els.map((e) => e.getAttribute('href'))),
      )
      .toEqual([`#${targetHeadingId}`]);

    // ...and it follows the scroll rather than latching on the first match.
    await articleScroller.evaluate((element) =>
      element.scrollTo({ top: 0, behavior: 'instant' }),
    );
    await expect.poll(() => page.locator('.docs-toc-link[data-active]').count()).toBe(0);
  });

  test('every rail link resolves to a heading in the article', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ARTICLE);
    await expect(page.locator('article #connect-with-angular')).toBeVisible();

    const unresolved = await page.evaluate(() =>
      [...document.querySelectorAll('.docs-toc-link')]
        .map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? '')
        .filter((href) => !document.getElementById(href.slice(1))),
    );
    expect(unresolved).toEqual([]);
  });

  test('the library-neutral adapter page gets the same rail', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/docs/choosing-an-adapter');
    await expectWorkspaceReady(page);
    await expect(page.locator('.docs-workspace-article .docs-toc')).toBeVisible();
    expect(await page.locator('.docs-toc-link').count()).toBeGreaterThan(3);
  });
});

test.describe('neutral docs workspace navigation', () => {
  for (const route of ['/docs', '/docs/choosing-an-adapter']) {
    test(`offers the shared mobile drawer and search handoff on ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route);
      await expectWorkspaceReady(page);
      await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-workspace-navigation-layout', 'toolbar');
      await expect(page.locator('[data-docs-control-plane]')).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const trigger = browseDocsTrigger(page);
      await expect(trigger).toHaveCount(1);
      await trigger.click();
      const drawer = page.getByRole('dialog', { name: 'Documentation control plane', exact: true });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole('button', { name: 'Framework', exact: true })).toBeVisible();
      await expect(drawer.getByRole('tab', { name: 'Guides' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(drawer).not.toBeVisible();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await drawer.getByRole('button', { name: /^Search docs( and API)?$/ }).click();
      await expect(drawer).not.toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Search documentation' })).toBeVisible();
    });
  }
});

test.describe('docs menu on phones (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  async function openMenu(page: import('@playwright/test').Page, route: string) {
    await page.goto(route);
    await expectWorkspaceReady(page);
    await browseDocsTrigger(page).click();
    const menu = page.getByRole('dialog', { name: 'Documentation control plane', exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.getByText('Browse', { exact: true })).toBeVisible();
    return menu;
  }

  test('opens on the API tab at the current export, and goes back, across tabs and to a guide', async ({ page }) => {
    const menu = await openMenu(page, '/docs/api/angular/injectAgent');
    await expect(menu.getByRole('tab', { name: 'API' })).toHaveAttribute('aria-selected', 'true');
    await expect(menu.getByRole('searchbox', { name: 'Filter exports' })).toHaveCount(0);
    const current = menu.getByRole('link', { name: 'injectAgent', exact: true });
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(current).toBeInViewport();
    const footer = menu.locator('footer.docs-mobile-menu-footer');
    await expect(footer.getByRole('link', { name: 'Demos' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'Blog' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'GitHub' })).toHaveAttribute('target', '_blank');
    await expect(footer.getByRole('link', { name: 'Talk to Us' })).toHaveAttribute('href', '/contact');

    // Back does not close the menu or navigate. The Angular library has two
    // import paths, so the exports level goes back to its import list.
    await menu.getByRole('button', { name: 'Back to Angular', exact: true }).click();
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-api-panel]')).toHaveAttribute('data-api-panel', 'imports');

    // A group is drilled into and left again without closing the menu.
    await menu.getByRole('tab', { name: 'Guides' }).click();
    await expect(menu.getByRole('button', { name: /^LangGraph/ })).toBeVisible();
    await menu.getByRole('button', { name: /^LangGraph/ }).click();
    const back = menu.getByRole('button', { name: /All guides/ });
    await expect(back).toBeFocused();
    await back.click();
    await expect(menu.getByRole('button', { name: /^LangGraph/ })).toBeFocused();
    await expect(menu).toBeVisible();

    // Picking a destination closes the menu and navigates.
    await menu.getByRole('button', { name: /^LangGraph/ }).click();
    await menu.getByRole('link', { name: 'Streaming', exact: true }).click();
    await expect(menu).toHaveCount(0);
    await page.waitForURL('/docs/angular/langgraph/guides/streaming');
    // The workspace focuses its Docs panel heading (h2, tabindex -1), not the article h1.
    await expect(page.locator('[data-workspace-panel-target="Docs"]:visible')).toBeFocused();
  });

  test('the guide list clears both pinned rows in phone landscape', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    const menu = await openMenu(page, '/docs/angular/langgraph/guides/streaming');
    await expectAnimationsSettled(page);
    const current = menu.locator('a[aria-current="page"]');
    await expect(current).toBeInViewport({ ratio: 0.98 });
    const back = await menu.getByRole('button', { name: /All guides/ }).boundingBox();
    const row = await current.boundingBox();
    const footer = await menu.locator('footer').boundingBox();
    if (!back || !row || !footer) throw new Error('Missing navigation rows');
    expect(row.y).toBeGreaterThanOrEqual(back.y + back.height - 1);
    expect(row.y + row.height).toBeLessThanOrEqual(footer.y + 1);
  });

  test('opens on the Guides tab at the level with the current page marked', async ({ page }) => {
    const menu = await openMenu(page, ARTICLE);
    await expect(menu.getByRole('tab', { name: 'Guides' })).toHaveAttribute('aria-selected', 'true');
    await expect(menu.getByRole('button', { name: /All guides/ })).toBeVisible();
    const current = menu.locator('a[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toBeInViewport();
    await expectAnimationsSettled(page);
    // The footer never covers the last row of the list.
    // Both tab panels are in the DOM; the inactive one is hidden.
    const panel = menu.locator('.docs-mobile-menu-panel:not([hidden])');
    const panelBox = await panel.boundingBox();
    const footerBox = await menu.locator('footer.docs-mobile-menu-footer').boundingBox();
    expect((panelBox?.y ?? 0) + (panelBox?.height ?? 0)).toBeLessThanOrEqual(footerBox?.y ?? 0);
  });

  test('renders 44px rows, tabs and back row, and the library heading on the gutter', async ({ page }) => {
    const menu = await openMenu(page, ARTICLE);
    await expectAnimationsSettled(page);
    const heights = await menu.evaluate((root) => {
      const height = (el: Element) => el.getBoundingClientRect().height;
      const panel = root.querySelector('.docs-mobile-menu-panel:not([hidden])');
      return {
        rows: Array.from(panel?.querySelectorAll('.docs-mobile-row') ?? []).map(height),
        tabs: Array.from(root.querySelectorAll('[role="tab"]')).map(height),
        back: Array.from(panel?.querySelectorAll('.docs-mobile-back') ?? []).map(height),
      };
    });
    expect(heights.rows.length).toBeGreaterThan(3);
    expect(heights.tabs).toHaveLength(2);
    expect(heights.back).toHaveLength(1);
    for (const [kind, values] of Object.entries(heights))
      for (const value of values) expect(value, kind).toBeGreaterThanOrEqual(44);
    const heading = menu.locator('h2.docs-mobile-heading:not(.docs-mobile-group)');
    await expect(heading).toHaveCSS('font-size', '17px');
    await expect(heading).toHaveCSS('font-weight', '600');
    const text = await heading.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    });
    expect(Math.round(text)).toBe(16);
  });

  test('starts a drilled-in level at the top and restores the offset on the way back', async ({ page }) => {
    // Short enough that the library list scrolls.
    await page.setViewportSize({ width: 320, height: 568 });
    const menu = await openMenu(page, ARTICLE);
    await menu.getByRole('button', { name: /All guides/ }).click();
    const panel = menu.locator('.docs-mobile-menu-panel:not([hidden])');
    const chat = menu.getByRole('button', { name: /^Chat/ });
    // Finish the level transition before setting the scroll offset. Otherwise
    // the browser can still scroll the focused library into view.
    await expect(chat).toBeVisible();
    await expectAnimationsSettled(page);
    // Scroll the list, keeping the Chat row on screen so focus does not move it.
    const offset = await chat.evaluate((row) => {
      const scroller = row.closest('.docs-mobile-menu-panel') as HTMLElement;
      const top =
        row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      scroller.scrollTop = Math.min(scroller.scrollHeight - scroller.clientHeight, top - 44);
      return scroller.scrollTop;
    });
    expect(offset).toBeGreaterThan(0);
    await expect(chat).toBeInViewport({ ratio: 1 });
    await chat.click();
    await expect(menu.getByRole('heading', { level: 2, name: 'Chat', exact: true })).toBeVisible();
    await expectAnimationsSettled(page);
    expect(await panel.evaluate((el) => el.scrollTop)).toBe(0);
    await panel.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await menu.getByRole('button', { name: /All guides/ }).click();
    await expect(chat).toBeFocused();
    await expectAnimationsSettled(page);
    await expect(chat).toBeInViewport({ ratio: 1 });
    expect(Math.abs((await panel.evaluate((el) => el.scrollTop)) - offset)).toBeLessThanOrEqual(1);
  });

  test('draws the same two-row footer on guide and API pages', async ({ page }) => {
    const measure = async (route: string) => {
      const menu = await openMenu(page, route);
      await expectAnimationsSettled(page);
      return menu.locator('footer.docs-mobile-menu-footer').evaluate((footer) => {
        const box = (el: Element | null) => {
          const rect = el?.getBoundingClientRect();
          return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
        };
        return {
          footer: box(footer),
          picker: box(footer.querySelector('.docs-mobile-menu-footer-picker button[aria-haspopup="menu"]')),
          cta: box(footer.querySelector('.docs-mobile-menu-footer-cta')),
        };
      });
    };
    const guide = await measure(ARTICLE);
    const api = await measure('/docs/api/angular/injectAgent');
    for (const footer of [guide, api]) {
      expect(footer.picker?.x).toBe(16);
      expect(footer.picker?.height).toBe(44);
      expect(footer.cta?.height).toBe(44);
      expect(footer.picker?.y).toBe(footer.cta?.y);
    }
    expect(guide).toEqual(api);
  });

  test('switching to API and choosing an export closes the menu and changes the page', async ({ page }) => {
    const menu = await openMenu(page, ARTICLE);
    await menu.getByRole('tab', { name: 'API' }).click();
    await menu.getByRole('link', { name: 'API reference' }).click();
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(/\/docs\/api$/);
    await browseDocsTrigger(page).click();
    const reopened = page.getByRole('dialog', { name: 'Documentation control plane', exact: true });
    await expect(reopened.getByRole('tab', { name: 'API' })).toHaveAttribute('aria-selected', 'true');
    await reopened.getByRole('button', { name: 'Angular', exact: true }).click();
    await reopened.getByRole('button', { name: '@threadplane/angular', exact: true }).click();
    await reopened.getByRole('link', { name: 'injectAgent', exact: true }).click();
    await expect(reopened).toHaveCount(0);
    await expect(page).toHaveURL(/\/docs\/api\/angular\/injectAgent$/);
  });
});

test.describe('docs shell layout', () => {
  test('the workspace navigation and TOC hold through a full article scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);

    const navH = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
    );
    const tops = async () => ({
      plane: await page.locator('[data-workspace-desktop-navigation]').evaluate((el) => Math.round(el.getBoundingClientRect().top)),
      toc: await page.locator('.docs-toc').evaluate((el) => Math.round(el.getBoundingClientRect().top)),
    });

    const initial = await tops();
    const articleScroller = page.locator('.docs-workspace-article');

    expect(initial.plane).toBe(navH);
    expect(initial.toc).toBeGreaterThan(navH);
    await articleScroller.evaluate((element) =>
      element.scrollTo({ top: 4000, behavior: 'instant' }),
    );
    expect(await tops()).toEqual(initial);
    await articleScroller.evaluate((element) =>
      element.scrollTo({ top: element.scrollHeight, behavior: 'instant' }),
    );
    expect(await tops()).toEqual(initial);
  });

  test('breadcrumb, prose and prev/next share one right edge', async ({ page }) => {
    // The header block used to stretch to the full content width while the
    // article and the prev/next rail sat at max-w-3xl, so PageActions floated
    // ~500px right of the column it belongs to.
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);
    const docsPanel = page.getByRole('region', { name: 'Docs workspace panel' });

    const right = (selector: string) =>
      docsPanel.locator(selector).evaluate((el) => Math.round(el.getBoundingClientRect().right));

    const article = await right('article');
    const prevNext = await right('.docs-prevnext');

    // Page actions moved to the workspace header menu, so the article has no
    // header row left to align. Prev/next sits inside the article's
    // horizontal padding.
    await expect(docsPanel.locator('.docs-page-header')).toHaveCount(0);
    expect(article - prevNext).toBeGreaterThanOrEqual(0);
    expect(article - prevNext).toBeLessThanOrEqual(48);
  });
});

test.describe('Page actions', () => {
  for (const width of [320, 768, 1024, 1440]) {
    test(`live in the header menu, contained at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(ARTICLE);
      await expectWorkspaceReady(page);

      // One three-dot menu: the article carries no trigger of its own.
      await expect(page.getByRole('button', { name: 'Page actions' })).toHaveCount(0);
      await expect(page.getByRole('tooltip', { name: 'Page actions' })).toHaveCount(0);
      const toolbar = page.locator('[data-workspace-toolbar]');
      const trigger = toolbar.getByRole('button', { name: TOOLS, exact: true });
      await expect(trigger).toBeVisible();

      const triggerBox = await trigger.boundingBox();
      expect(triggerBox).not.toBeNull();
      if (!triggerBox) throw new Error('Expected header menu trigger geometry');
      expect(triggerBox.width).toBeGreaterThanOrEqual(44);
      expect(triggerBox.height).toBeGreaterThanOrEqual(44);

      await trigger.click();
      const menu = page.getByRole('menu', { name: TOOLS, exact: true });
      await expect(menu).toBeVisible();
      await expect
        .poll(() =>
          menu
            .getByRole('menuitem')
            .evaluateAll((items) => items.map((item) => item.textContent?.trim())),
        )
        .toEqual(
          width < 768
            ? [
                // A phone sheet lists the outline headings directly instead of an "On this page" row.
                ...(await menu.locator('.docs-page-actions-heading').allTextContents()).map((text) => text.trim()),
                ...PAGE_ACTION_LABELS.slice(1),
                'Activity',
                'Settings',
              ]
            : [...PAGE_ACTION_LABELS, 'Activity', 'Settings'],
        );
      if (width < 768) {
        await expect(menu).toHaveAttribute('data-presentation', 'sheet');
        await expect(menu.locator('.docs-page-actions-heading').first()).toBeVisible();
      }
      await expect(menu.getByRole('separator')).toHaveCount(1);
      await expectAnimationsSettled(page);

      const menuBox = await menu.boundingBox();
      expect(menuBox).not.toBeNull();
      if (!menuBox) throw new Error('Expected open header menu geometry');
      const viewport = await page.evaluate(() => ({
        height: window.visualViewport?.height ?? window.innerHeight,
        width: window.visualViewport?.width ?? window.innerWidth,
        x: window.visualViewport?.offsetLeft ?? 0,
        y: window.visualViewport?.offsetTop ?? 0,
      }));
      // A phone sheet is anchored to the viewport edges; a popover keeps a safe inset.
      const safeInset = width < 768 ? 0 : 8;
      expect(menuBox.x).toBeGreaterThanOrEqual(viewport.x + safeInset);
      expect(menuBox.y).toBeGreaterThanOrEqual(viewport.y + safeInset);
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(
        viewport.x + viewport.width - safeInset,
      );
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(
        viewport.y + viewport.height - safeInset,
      );

      const documentGeometry = await page.evaluate(() => {
        const articleScroller = document.querySelector('.docs-workspace-article');
        if (!(articleScroller instanceof HTMLElement)) {
          throw new Error('Expected docs article scroller');
        }
        return {
          articleClientWidth: articleScroller.clientWidth,
          articleScrollWidth: articleScroller.scrollWidth,
          rootClientWidth: document.documentElement.clientWidth,
          rootScrollWidth: document.documentElement.scrollWidth,
        };
      });
      expect(documentGeometry.articleScrollWidth).toBeLessThanOrEqual(
        documentGeometry.articleClientWidth,
      );
      expect(documentGeometry.rootScrollWidth).toBeLessThanOrEqual(
        documentGeometry.rootClientWidth,
      );
    });
  }

  test('runs one keyboard order across page links and workspace buttons', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);

    const trigger = page.getByRole('button', { name: TOOLS, exact: true });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: TOOLS, exact: true });
    const item = (name: string | RegExp) =>
      menu.getByRole('menuitem', { name, exact: typeof name === 'string' });
    await expect(item('On this page')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(item('Copy page as Markdown')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(item('Open in ChatGPT')).toBeFocused();
    await page.keyboard.press('End');
    await expect(item('Settings')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(item(/^Activity/)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(item('Edit on GitHub')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(item('On this page')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(item('Settings')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(item('On this page')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu).toHaveCount(0);

    await trigger.click();
    await expect(menu).toBeVisible();
    await page.locator('.docs-prose h1').click();
    await expect(menu).toHaveCount(0);
  });

  test('On this page focuses the visible rail, or lists the headings in the menu', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);
    const trigger = page.getByRole('button', { name: TOOLS, exact: true });
    const menu = page.getByRole('menu', { name: TOOLS, exact: true });

    await trigger.click();
    await menu.getByRole('menuitem', { name: 'On this page', exact: true }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('#docs-on-this-page')).toBeFocused();

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator('#docs-on-this-page')).toBeHidden();
    await trigger.click();
    // On a phone the menu is a bottom sheet and the outline is listed directly.
    await expect(menu).toHaveAttribute('data-presentation', 'sheet');
    const headings = menu.locator('.docs-page-actions-heading');
    await expect(headings.first()).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'On this page', exact: true })).toHaveCount(0);

    const target = await headings.first().getAttribute('href');
    expect(target).toMatch(/^#.+/);
    await headings.first().click();
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${target}$`));
  });

  test('opens as a bottom sheet on a phone and stays a popover on a tablet', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);
    const trigger = page.getByRole('button', { name: TOOLS, exact: true });
    const menu = page.getByRole('menu', { name: TOOLS, exact: true });
    await trigger.click();
    await expect(menu).toHaveAttribute('data-presentation', 'sheet');
    await expectAnimationsSettled(page);
    const box = await menu.boundingBox();
    if (!box) throw new Error('Expected sheet geometry');
    expect(box.x).toBe(0);
    expect(Math.round(box.width)).toBe(375);
    expect(Math.round(box.y + box.height)).toBe(812);
    await expect(page.locator('[data-workspace-toolbar-scrim]')).toBeVisible();
    // The sheet covers the site header and the tab bar.
    const topmost = await page.evaluate(() => {
      const element = document.elementFromPoint(187, 20);
      return element?.hasAttribute('data-workspace-toolbar-scrim') ?? false;
    });
    expect(topmost).toBe(true);

    const labels = await menu.locator('[data-workspace-toolbar-group-label]').allTextContents();
    expect(labels.map((label) => label.trim())).toEqual(['On this page', 'Page', 'Workspace']);

    // Tab stays inside the sheet.
    const count = await menu.getByRole('menuitem').count();
    for (let step = 0; step < count + 2; step += 1) {
      await page.keyboard.press('Tab');
      expect(await menu.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page.locator('[data-workspace-toolbar-scrim]').click({ position: { x: 187, y: 20 } });
    await expect(menu).toHaveCount(0);

    await page.setViewportSize({ width: 768, height: 900 });
    await trigger.click();
    await expect(menu).toHaveAttribute('data-presentation', 'popover');
    await expect(page.locator('[data-workspace-toolbar-scrim]')).toHaveCount(0);
  });

  test('keeps a visible system-color trigger boundary and focus indicator', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(ARTICLE);
    await expectWorkspaceReady(page);

    const trigger = page.getByRole('button', { name: TOOLS, exact: true });
    await page.keyboard.press('Tab');
    await trigger.focus();
    const styles = await trigger.evaluate((element) => {
      const reference = document.createElement('div');
      reference.style.color = 'CanvasText';
      reference.style.backgroundColor = 'Canvas';
      reference.style.outline = '2px solid Highlight';
      reference.style.forcedColorAdjust = 'none';
      document.body.append(reference);

      const style = getComputedStyle(element);
      const referenceStyle = getComputedStyle(reference);
      const result = {
        system: {
          canvas: referenceStyle.backgroundColor,
          canvasText: referenceStyle.color,
          highlight: referenceStyle.outlineColor,
        },
        trigger: {
          backgroundColor: style.backgroundColor,
          borderColor: style.borderTopColor,
          borderStyle: style.borderTopStyle,
          borderWidth: style.borderTopWidth,
          outlineColor: style.outlineColor,
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
        },
      };
      reference.remove();
      return result;
    });

    expect(styles.trigger.backgroundColor).toBe(styles.system.canvas);
    expect(styles.trigger.borderColor).toBe(styles.system.canvasText);
    expect(styles.trigger.borderColor).not.toBe(styles.trigger.backgroundColor);
    expect(styles.trigger.borderStyle).not.toBe('none');
    expect(Number.parseFloat(styles.trigger.borderWidth)).toBeGreaterThan(0);
    expect(styles.trigger.outlineColor).toBe(styles.system.highlight);
    expect(styles.trigger.outlineStyle).not.toBe('none');
    expect(Number.parseFloat(styles.trigger.outlineWidth)).toBeGreaterThan(0);
  });
});
