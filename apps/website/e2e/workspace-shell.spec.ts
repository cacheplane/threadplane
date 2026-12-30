import { expect, test, type Locator, type Page } from './fixtures/website-test';
import { browseDocsTrigger, hideDevelopmentIndicator } from './fixtures/workspace-controls';

const streamingDocsPath = '/docs/angular/langgraph/guides/streaming';
const persistenceDocsPath = '/docs/angular/langgraph/guides/persistence';
const mappedDocsOnlyPath = '/docs/angular/langgraph/getting-started/introduction';
const unmappedDocsOnlyPath = '/docs/angular/langgraph/getting-started/installation';
const durableExecutionDocsPath = '/docs/angular/langgraph/guides/durable-execution';

declare global {
  interface Window {
    __websiteAboutBlankMounted?: boolean;
    __websiteRuntimePhases?: string[];
  }
}

const modeButton = (page: Page, mode: 'Docs' | 'Run' | 'Code' | 'API') =>
  page.locator(`[data-workspace-toolbar-mode="${mode}"]`);

async function openUtility(page: Page, utility: 'Activity' | 'Settings') {
  await page.getByRole('button', { name: 'Page and workspace tools', exact: true }).click();
  await page.getByRole('menuitem', { name: utility, exact: true }).click();
}

const visiblePanel = (page: Page, mode: 'Docs' | 'Run' | 'Code' | 'API') =>
  page.locator(`[data-workspace-panel-target="${mode}"]`).filter({
    visible: true,
  });

async function expectMode(page: Page, mode: 'Docs' | 'Run' | 'Code' | 'API') {
  const shell = page.locator('[data-workspace-shell]');
  await expect(shell).toHaveAttribute('data-hydrated', 'true');
  await expect(shell).toHaveAttribute('data-workspace-mode', mode);
  await expect(visiblePanel(page, mode)).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  );
  expect(overflow, label).toBeLessThanOrEqual(1);
}

async function markRuntimeFrame(frame: Locator) {
  await frame.evaluate((element) => {
    element.setAttribute('data-e2e-runtime-frame', crypto.randomUUID());
  });
  return frame.getAttribute('data-e2e-runtime-frame');
}

async function installRuntimeObservation(page: Page) {
  await page.addInitScript(() => {
    window.__websiteAboutBlankMounted = false;
    window.__websiteRuntimePhases = [];

    const recordPhase = (phase: string | null) => {
      if (phase && !window.__websiteRuntimePhases?.includes(phase)) {
        window.__websiteRuntimePhases?.push(phase);
      }
    };
    const inspectElement = (element: Element) => {
      const frames = element.matches('iframe')
        ? [element]
        : Array.from(element.querySelectorAll('iframe'));
      for (const frame of frames) {
        if (frame.getAttribute('src') === 'about:blank') {
          window.__websiteAboutBlankMounted = true;
        }
      }
      const statuses = element.matches('[data-runtime-phase]')
        ? [element]
        : Array.from(element.querySelectorAll('[data-runtime-phase]'));
      for (const status of statuses) {
        recordPhase(status.getAttribute('data-runtime-phase'));
      }
    };
    const inspectCurrent = () => {
      for (const element of document.querySelectorAll(
        'iframe, [data-runtime-phase]'
      )) {
        inspectElement(element);
      }
    };

    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof Element) {
          if (
            record.attributeName === 'src' &&
            record.target.matches('iframe') &&
            record.oldValue === 'about:blank'
          ) {
            window.__websiteAboutBlankMounted = true;
          }
          if (record.attributeName === 'data-runtime-phase') {
            recordPhase(record.oldValue);
          }
          inspectElement(record.target);
        } else if (record.type === 'childList') {
          for (const node of record.addedNodes) {
            if (node instanceof Element) inspectElement(node);
          }
        }
      }
      inspectCurrent();
    }).observe(document, {
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['src', 'data-runtime-phase'],
      childList: true,
      subtree: true,
    });
    inspectCurrent();
    document.addEventListener('DOMContentLoaded', inspectCurrent, {
      once: true,
    });
  });
}

test.describe('workspace shell', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }) => {
    await hideDevelopmentIndicator(page);
  });

  test('reading Docs, Code and API leaves the live example unloaded until Run', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let runtimeRequests = 0;
    page.on('request', (request) => {
      if (
        request.isNavigationRequest() &&
        !request.redirectedFrom() &&
        new URL(request.url()).searchParams.has('cockpit_host')
      ) {
        runtimeRequests++;
      }
    });
    await page.goto(streamingDocsPath);
    await expectMode(page, 'Docs');
    for (const mode of ['Code', 'API', 'Docs'] as const) {
      await modeButton(page, mode).click();
      await expectMode(page, mode);
      await expect(page.locator('[data-workspace-panel="Run"]')).toHaveCount(0);
    }
    expect(runtimeRequests).toBe(0);
    await modeButton(page, 'Run').click();
    await expectMode(page, 'Run');
    await expect(
      page.locator('iframe[title="LangGraph Streaming live example"]')
    ).toBeVisible();
    await expect.poll(() => runtimeRequests).toBe(1);
  });

  test('moves Docs to Run to Code to API to Docs without replacing the runtime frame', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(streamingDocsPath);
    await expectMode(page, 'Docs');

    await modeButton(page, 'Run').click();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=run`);
    await expectMode(page, 'Run');
    await openUtility(page, 'Settings');
    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Close Settings' }).click();

    const frame = page.locator(
      'iframe[title="LangGraph Streaming live example"]'
    );
    await expect(frame).toBeVisible();
    const frameIdentity = await markRuntimeFrame(frame);
    expect(frameIdentity).toBeTruthy();

    for (const mode of ['Code', 'API', 'Docs'] as const) {
      await modeButton(page, mode).click();
      await expect(page).toHaveURL(
        mode === 'Docs'
          ? streamingDocsPath
          : `${streamingDocsPath}?mode=${mode.toLowerCase()}`
      );
      await expectMode(page, mode);
      await expect(
        page.locator(`iframe[data-e2e-runtime-frame="${frameIdentity}"]`)
      ).toBeAttached();
    }
  });

  test('runtime observer captures transient blank and unresponsive mutations', async ({
    page,
  }) => {
    await installRuntimeObservation(page);
    await page.goto(streamingDocsPath);

    await page.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.src = 'about:blank';
      document.body.append(frame);
      frame.src = 'https://runtime.test/ready';

      const status = document.createElement('span');
      status.setAttribute('data-runtime-phase', 'ready');
      document.body.append(status);
      status.setAttribute('data-runtime-phase', 'unresponsive');
      status.setAttribute('data-runtime-phase', 'ready');
    });

    await expect
      .poll(() => page.evaluate(() => window.__websiteAboutBlankMounted))
      .toBe(true);
    await expect
      .poll(() => page.evaluate(() => window.__websiteRuntimePhases))
      .toContain('unresponsive');
  });

  test('reports Ready and Recheck activity without blank or unresponsive runtime phases', async ({
    page,
  }) => {
    await installRuntimeObservation(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${streamingDocsPath}?mode=run`);
    await expectMode(page, 'Run');
    await openUtility(page, 'Settings');
    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.__websiteAboutBlankMounted)).toBe(
      false
    );
    expect(
      await page.evaluate(() => window.__websiteRuntimePhases)
    ).not.toContain('unresponsive');

    await openUtility(page, 'Activity');
    await expect(
      page.locator('[data-activity-kind="runtime_check_requested"]')
    ).toHaveCount(1);
    await expect(
      page.locator('[data-activity-kind="runtime_ready"]')
    ).toHaveCount(1);
    await page.getByRole('button', { name: 'Close Activity' }).click();

    await openUtility(page, 'Settings');
    await page.getByRole('button', { name: 'Recheck' }).click();
    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    await openUtility(page, 'Activity');
    await expect(
      page.locator('[data-activity-kind="runtime_check_requested"]')
    ).toHaveCount(2);
    await expect(
      page.locator('[data-activity-kind="runtime_ready"]')
    ).toHaveCount(2);
    expect(
      await page.evaluate(() => window.__websiteRuntimePhases)
    ).not.toContain('unresponsive');
  });

  test('restores mode and capability navigation through Back and Forward', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(streamingDocsPath);
    const shell = page.locator('[data-workspace-shell]');
    await shell.evaluate((element) => {
      element.setAttribute('data-e2e-shell-lifetime', 'original');
    });

    await modeButton(page, 'Run').click();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=run`);
    await expectMode(page, 'Run');
    await modeButton(page, 'Code').click();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=code`);
    await expectMode(page, 'Code');

    await page.goBack();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=run`);
    await expectMode(page, 'Run');
    await page.goForward();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=code`);
    await expectMode(page, 'Code');

    await page.getByRole('link', { name: 'Persistence', exact: true }).click();
    await expect(page).toHaveURL(persistenceDocsPath);
    await expectMode(page, 'Docs');
    await expect(shell).toHaveAttribute('data-e2e-shell-lifetime', 'original');
    await openUtility(page, 'Activity');
    await expect(page.getByText('Mode changed to Code')).toBeVisible();
    await expect(
      page.locator('[data-activity-capability]').first()
    ).toContainText('streaming');
    await page.getByRole('button', { name: 'Close Activity' }).click();
    await page.goBack();
    await expect(page).toHaveURL(`${streamingDocsPath}?mode=code`);
    await expectMode(page, 'Code');
    await expect(shell).toHaveAttribute('data-e2e-shell-lifetime', 'original');
    await page.goForward();
    await expect(page).toHaveURL(persistenceDocsPath);
    await expectMode(page, 'Docs');
    await expect(shell).toHaveAttribute('data-e2e-shell-lifetime', 'original');
  });

  for (const query of ['mode=run&mode=code', 'mode=invalid']) {
    test(`normalizes ${query} to the canonical Docs URL`, async ({ page }) => {
      await page.goto(`${streamingDocsPath}?${query}`);
      await expect(page).toHaveURL(streamingDocsPath);
      await expectMode(page, 'Docs');
      await modeButton(page, 'Code').click();
      await expect(page).toHaveURL(`${streamingDocsPath}?mode=code`);
      await expectMode(page, 'Code');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(streamingDocsPath);
      await expectMode(page, 'Docs');
    });
  }

  test('opens fallback Run and generated API on pages without an example', async ({
    page,
  }) => {
    await page.goto(`${mappedDocsOnlyPath}?mode=run`);
    await expectMode(page, 'Run');
    await expect(page.getByRole('heading', { name: 'See it in action.' })).toBeVisible();

    await page.goto(`${unmappedDocsOnlyPath}?mode=api`);
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-workspace-kind',
      'docs-only'
    );
    await expectMode(page, 'API');
    await expect(page.getByRole('heading', { name: 'API reference', exact: true })).toBeVisible();
    for (const mode of ['Code'] as const) {
      await expect(modeButton(page, mode)).toHaveAttribute(
        'aria-disabled',
        'true'
      );
      await expect(modeButton(page, mode)).toHaveAccessibleDescription(
        new RegExp(
          `${mode} is unavailable because this page has no workspace capability`,
          'i'
        )
      );
    }
  });

  for (const path of ['/docs/choosing-an-adapter', '/docs']) {
    test(`docs-only ${path} opens examples and APIs within the shared workspace`, async ({ page }) => {
      const panel = (mode: 'Docs' | 'Run' | 'API') =>
        page.getByRole('region', { name: `${mode} workspace panel`, exact: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await expectMode(page, 'Docs');
      await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-workspace-kind', 'docs-only');
      const docsHeading = await panel('Docs').getByRole('heading', { level: 1 }).innerText();
      await expect(page.locator('[data-docs-control-plane]')).toHaveCount(0);
      for (const mode of ['Code'] as const) {
        const control = modeButton(page, mode);
        await expect(control).toHaveAttribute('aria-disabled', 'true');
        await expect(control).toHaveAccessibleDescription(
          new RegExp(
            `${mode} is unavailable because this page has no workspace capability`,
            'i'
          )
        );
        await expect(control).not.toHaveAttribute('href', /.+/);
        await expect(control).not.toHaveAttribute('target', /.+/);
        await control.focus();
        await expect(control).toBeFocused();
        await control.click({ force: true });
        await expect(page).toHaveURL(path);
        await expectMode(page, 'Docs');
      }
      await expect(page.getByRole('button', { name: /^Search docs( and API)?$/ })).toBeVisible();
      await modeButton(page, 'Run').click();
      await expectMode(page, 'Run');
      await expect(page).toHaveURL(`${path}?mode=run`);
      await expect(panel('Run').getByRole('heading', { name: 'See it in action.' })).toBeVisible();
      await expect(panel('Run').locator('a.docs-example-card').first()).toBeVisible();
      await expect(panel('Run').locator('a.docs-example-card').first()).toHaveAttribute('href', /\/docs\/.+\?mode=run/);

      await modeButton(page, 'API').click();
      await expectMode(page, 'API');
      await expect(page).toHaveURL(`${path}?mode=api`);
      await expect(panel('API').getByRole('heading', { name: 'API reference', exact: true })).toBeVisible();
      const packageLink = panel('API').locator('.api-reference-entrypoint-card h2 a').first();
      await expect(packageLink).toBeVisible();
      await expect(packageLink).toHaveAttribute('href', /\/docs\/api\/.+/);

      await modeButton(page, 'Docs').click();
      await expectMode(page, 'Docs');
      await expect(page).toHaveURL(path);
      await expect(panel('Docs').getByRole('heading', { level: 1 })).toHaveText(docsHeading, { useInnerText: true });
    });
  }

  test('serves the formerly workspace-only capabilities as docs pages with Run available', async ({
    page,
  }) => {
    const response = await page.goto(durableExecutionDocsPath);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(durableExecutionDocsPath);
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'aria-label',
      'Documentation workspace'
    );
    await expectMode(page, 'Docs');
    await modeButton(page, 'Run').click();
    await expect(page).toHaveURL(`${durableExecutionDocsPath}?mode=run`);
    await expect(
      page.locator('iframe[title="LangGraph Durable Execution live example"]')
    ).toBeAttached();

    const missing = await page.goto('/workspace/langgraph/durable-execution');
    expect(missing?.status()).toBe(404);
  });

  test('only builds desktop navigation when the docs toolbar has room for it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(streamingDocsPath);
    await expectMode(page, 'Docs');
    const pane = page.locator(
      '[data-workspace-desktop-navigation] [data-control-plane-pane]'
    );
    await expect(pane).toHaveCount(0);
    await page.setViewportSize({ width: 1023, height: 844 });
    await expect(browseDocsTrigger(page)).toBeVisible();
    await expect(pane).toHaveCount(0);
    await page.setViewportSize({ width: 1024, height: 844 });
    await expect(
      pane.getByRole('button', { name: 'Search docs' })
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await browseDocsTrigger(page).click();
    await expect(page.getByRole('tab', { name: 'Guides' })).toBeVisible();
  });

  test('renders the desktop docs pane and persistent mode toolbar at the 64rem breakpoint', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(streamingDocsPath);
    await expectNoHorizontalOverflow(page, 'desktop workspace');

    const desktop = page.locator('[data-workspace-desktop-navigation]');
    await expect(desktop).toBeVisible();
    await expect(desktop.locator('[data-control-plane-rail]')).toHaveCount(0);
    await expect(desktop.locator('[data-control-plane-pane]')).toBeVisible();
    await expect(desktop.getByRole('button', { name: 'Search docs' })).toBeVisible();
    await expect(page.locator('[data-workspace-toolbar]')).toBeVisible();
    for (const mode of ['Docs', 'Run', 'Code', 'API'] as const)
      await expect(modeButton(page, mode)).toBeVisible();
    await expect(browseDocsTrigger(page)).toHaveCount(0);
  });

  for (const viewport of [
    { width: 1440, height: 900, surface: 'wide desktop' },
    { width: 1024, height: 900, surface: 'desktop breakpoint' },
    { width: 768, height: 900, surface: 'tablet breakpoint' },
    { width: 320, height: 844, surface: 'compact mobile' },
  ] as const) {
    test(`${viewport.surface} keeps workspace controls reachable without overflow`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(`${streamingDocsPath}?mode=run`);
      await expectMode(page, 'Run');
      await expectNoHorizontalOverflow(page, `Website at ${viewport.width}px`);

      const desktopNavigation = page.locator(
        '[data-workspace-desktop-navigation]'
      );
      const trigger = browseDocsTrigger(page);
      await expect(modeButton(page, 'Run')).toBeVisible();
      if (viewport.width >= 1024) {
        await expect(desktopNavigation).toBeVisible();
        await expect(trigger).toHaveCount(0);
        await expect(desktopNavigation.getByRole('button', { name: 'Search docs' })).toBeVisible();
        await openUtility(page, 'Settings');
        await expect(page.getByRole('button', { name: 'Runtime', exact: true })).toBeVisible();
        await openUtility(page, 'Activity');
        await expect(
          page.getByRole('heading', { name: 'Activity' })
        ).toBeVisible();
      } else if (viewport.width === 768) {
        await expect(desktopNavigation).toBeHidden();
        await expect(trigger).toBeVisible();
        await trigger.click();
        const dialog = page.getByRole('dialog', {
          name: 'Documentation control plane context',
        });
        await expect(dialog.getByRole('button', { name: 'Search docs' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await openUtility(page, 'Settings');
        await expect(dialog.getByRole('button', { name: 'Runtime', exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: 'Close Settings' }).click();
        await expect(dialog).toHaveCount(0);
        await openUtility(page, 'Activity');
        await expect(
          dialog.getByRole('heading', { name: 'Activity' })
        ).toBeVisible();
      } else {
        await expect(desktopNavigation).toBeHidden();
        await expect(trigger).toBeVisible();
        const triggerBox = await trigger.boundingBox();
        expect(triggerBox?.width).toBeGreaterThanOrEqual(44);
        expect(triggerBox?.height).toBeGreaterThanOrEqual(44);
        await trigger.click();
        const dialog = page.getByRole('dialog', {
          name: 'Documentation control plane',
        });
        await expect(dialog.getByRole('button', { name: 'Search docs' })).toBeVisible();
        await expect(dialog.locator('[data-control-plane-rail]')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await openUtility(page, 'Settings');
        await expect(dialog.getByRole('button', { name: 'Runtime', exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: 'Close Settings' }).click();
        await expect(dialog.getByRole('button', { name: 'Search docs' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await openUtility(page, 'Activity');
        await expect(
          dialog.getByRole('heading', { name: 'Activity' })
        ).toBeVisible();
      }
    });
  }

  test('pins a 40px sub-bar to the top and the mode tabs to the bottom on phones', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(streamingDocsPath);
    await expectNoHorizontalOverflow(page, 'mobile sub-bar');

    const modes = page.locator('[data-workspace-toolbar-modes]');
    const modesBox = await modes.boundingBox();
    expect(modesBox).not.toBeNull();
    expect(Math.abs(modesBox!.y + modesBox!.height - 812)).toBeLessThanOrEqual(1);
    expect(modesBox!.height).toBeGreaterThanOrEqual(56);

    const widths: number[] = [];
    for (const mode of ['Docs', 'Run', 'Code', 'API'] as const) {
      const box = await modeButton(page, mode).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      widths.push(box!.width);
    }
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);

    const toolbar = page.locator('[data-workspace-toolbar]');
    const toolbarBox = await toolbar.boundingBox();
    expect(toolbarBox?.height).toBe(40);

    // Scroll whichever element owns the article scroll, plus the page itself.
    // The Docs panel target is the panel's heading; the panel is its parent.
    const scrolled = await page.evaluate(() => {
      const panel = document.querySelector('[data-workspace-panel-target="Docs"]')?.parentElement;
      const scrollers = [
        document.scrollingElement,
        ...(panel ? [panel, ...panel.querySelectorAll('*')] : []),
      ].filter((element): element is Element => !!element && element.scrollHeight > element.clientHeight + 1);
      let moved = 0;
      for (const element of scrollers) {
        const before = element.scrollTop;
        element.scrollTop += 600;
        moved += element.scrollTop - before;
      }
      return moved;
    });
    expect(scrolled).toBeGreaterThan(0);
    // Pinned directly under the fixed 48px site header.
    const headerBox = await page.locator('nav[data-site-navigation]').boundingBox();
    const afterScroll = await toolbar.boundingBox();
    expect(afterScroll?.y).toBe(toolbarBox?.y);
    expect(Math.abs((afterScroll?.y ?? 0) - ((headerBox?.y ?? 0) + (headerBox?.height ?? 0)))).toBeLessThanOrEqual(1);

    // The end of the article can be scrolled fully above the tab bar.
    const last = await page.evaluate(() => {
      document.scrollingElement?.scrollTo(0, document.scrollingElement.scrollHeight);
      const panel = document.querySelector('[data-workspace-panel-target="Docs"]')?.parentElement;
      if (!panel) return Number.POSITIVE_INFINITY;
      [panel, ...panel.querySelectorAll('*')].forEach((element) => {
        if (element.scrollHeight > element.clientHeight + 1) element.scrollTop = element.scrollHeight;
      });
      const article = panel.querySelector('article');
      if (!article) return Number.POSITIVE_INFINITY;
      const leaf = article.lastElementChild ?? article;
      return leaf.getBoundingClientRect().bottom;
    });
    expect(last).toBeLessThanOrEqual(modesBox!.y + 1);
  });

  test('keeps the tools button inside the viewport at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(streamingDocsPath);
    const tools = await page
      .getByRole('button', { name: 'Page and workspace tools', exact: true })
      .boundingBox();
    expect(tools).not.toBeNull();
    expect(tools!.x + tools!.width).toBeLessThanOrEqual(320 - 8);
  });

  test('uses tablet disclosure, focuses destinations, and restores utility focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto(streamingDocsPath);
    await expectNoHorizontalOverflow(page, 'tablet workspace');

    const desktop = page.locator('[data-workspace-desktop-navigation]');
    await expect(desktop).toBeHidden();
    await expect(desktop.locator('[data-control-plane-rail]')).toHaveCount(0);
    await expect(desktop.locator('[data-control-plane-pane]')).toBeHidden();
    const contextTrigger = browseDocsTrigger(page);
    await expect(contextTrigger).toBeVisible();

    const tools = page.getByRole('button', { name: 'Page and workspace tools', exact: true });
    await openUtility(page, 'Activity');
    const dialog = page.getByRole('dialog', {
      name: 'Documentation control plane context',
    });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { name: 'Activity' })
    ).toBeFocused();

    await dialog.getByRole('button', { name: 'Close Activity' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(tools).toBeFocused();
    await openUtility(page, 'Settings');
    await expect(
      dialog.getByRole('heading', { name: 'Settings' })
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(
      dialog.getByRole('heading', { name: 'Settings' })
    ).toBeHidden();
    await expect(tools).toBeFocused();

    await modeButton(page, 'Code').click();
    await expect(dialog).toBeHidden();
    await expectMode(page, 'Code');
    await expect(visiblePanel(page, 'Code')).toBeFocused();

    await contextTrigger.click();
    await dialog
      .getByRole('link', { name: 'Persistence', exact: true })
      .click();
    await expect(page).toHaveURL(persistenceDocsPath);
    await expect(dialog).toBeHidden();
    await expectMode(page, 'Docs');
    await expect(visiblePanel(page, 'Docs')).toBeFocused();
  });

  test('uses a modal control plane below 48rem and restores Escape focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 767, height: 844 });
    await page.goto(streamingDocsPath);
    await expectNoHorizontalOverflow(page, 'mobile workspace');

    await expect(
      page.locator('[data-workspace-desktop-navigation]')
    ).toBeHidden();
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
    const trigger = browseDocsTrigger(page);
    await expect(trigger).toBeVisible();
    await page.evaluate(() => {
      const element = document.createElement('div');
      element.className = 'toast-root';
      element.setAttribute('data-announcement-toast', '');
      element.setAttribute('data-mounted', '');
      element.textContent = 'Visible announcement fixture';
      document
        .querySelector('[data-announcement-region]')
        ?.appendChild(element);
    });
    const announcement = page.locator('[data-announcement-toast]');
    const announcementRegion = page.locator('[data-announcement-region]');
    await expect(announcement).toBeVisible();
    await trigger.click();

    const dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    const globalNavigation = page.locator('[data-site-navigation]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(globalNavigation).toHaveAttribute('inert', '');
    await expect(announcementRegion).toHaveAttribute('inert', '');
    await expect(announcementRegion).toHaveAttribute(
      'data-workspace-modal-hidden',
      ''
    );
    await expect(announcement).toBeHidden();
    await page.evaluate(() => {
      const lateToast = document.createElement('button');
      lateToast.setAttribute('data-late-announcement', '');
      lateToast.textContent = 'Late announcement fixture';
      document
        .querySelector('[data-announcement-region]')
        ?.appendChild(lateToast);
    });
    const lateAnnouncement = page.locator('[data-late-announcement]');
    await expect(lateAnnouncement).toBeHidden();
    await expect(page.locator('[data-workspace-surface]')).toHaveAttribute(
      'inert',
      ''
    );

    await dialog.getByRole('button', { name: 'Close navigation' }).focus();
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await dialog.getByRole('button', { name: 'Close navigation' }).click();
    await expect(dialog).toBeHidden();
    await modeButton(page, 'Run').click();
    await expectMode(page, 'Run');
    await expect(visiblePanel(page, 'Run')).toBeFocused();

    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveAttribute('data-state', 'closing');
    await expect(globalNavigation).toHaveAttribute('inert', '');
    await expect(announcementRegion).toHaveAttribute('inert', '');
    await expect(lateAnnouncement).toBeHidden();
    await expect(dialog).toHaveCount(0);
    await expect(globalNavigation).not.toHaveAttribute('inert', '');
    await expect(announcementRegion).not.toHaveAttribute('inert', '');
    await expect(announcementRegion).not.toHaveAttribute(
      'data-workspace-modal-hidden',
      ''
    );
    await expect(announcement).toBeHidden();
    await expect(lateAnnouncement).toBeHidden();
    await expect(trigger).toBeFocused();
    await modeButton(page, 'Docs').click();
    await expectMode(page, 'Docs');
    await expect(announcement).toBeVisible();
    await expect(lateAnnouncement).toBeVisible();
    await announcement.evaluate((element) => element.remove());
    await lateAnnouncement.evaluate((element) => element.remove());
  });

  test('opens the docs menu as a full-screen Browse frame on phones', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(streamingDocsPath);
    const trigger = browseDocsTrigger(page);
    await expect(trigger).toBeVisible();
    // The toolbar copy is hidden, so the only trigger lives in the site header.
    await expect(
      page.locator('[data-workspace-toolbar] .workspace-mobile-navigation-trigger')
    ).toBeHidden();
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error('Expected the menu trigger to have a box');
    await trigger.click();

    const dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Browse', { exact: true })).toBeVisible();
    const panel = dialog.locator('.workspace-mobile-control-plane-panel');
    // The entry animation ends on the identity transform, which computes to a matrix.
    await expect(panel).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    const panelBox = await panel.boundingBox();
    expect(panelBox).toMatchObject({ x: 0, y: 0, width: 375, height: 812 });

    const close = dialog.getByRole('button', { name: 'Close navigation' });
    const closeBox = await close.boundingBox();
    if (!closeBox) throw new Error('Expected the close button to have a box');
    expect(closeBox.width).toBeGreaterThanOrEqual(44);
    expect(closeBox.height).toBeGreaterThanOrEqual(44);
    const centre = (box: { x: number; y: number; width: number; height: number }) => ({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    expect(Math.abs(centre(closeBox).x - centre(triggerBox).x)).toBeLessThanOrEqual(2);
    expect(Math.abs(centre(closeBox).y - centre(triggerBox).y)).toBeLessThanOrEqual(2);

    // The frame covers the site header and the bottom tab bar.
    const topmost = await page.evaluate(() => [
      document.elementFromPoint(40, 24)?.closest('[role="dialog"]') !== null,
      document.elementFromPoint(187, 800)?.closest('[role="dialog"]') !== null,
    ]);
    expect(topmost).toEqual([true, true]);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('defers mobile documentation navigation and focuses each destination heading', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(streamingDocsPath);

    await browseDocsTrigger(page).click();
    let dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    await dialog.getByRole('link', { name: 'Streaming', exact: true }).click();
    await expect(page).toHaveURL(streamingDocsPath);
    await expect(dialog).toHaveCount(0);
    await expect(visiblePanel(page, 'Docs')).toBeFocused();

    await browseDocsTrigger(page).click();
    dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    await dialog
      .getByRole('link', { name: 'Persistence', exact: true })
      .click();
    await expect(page).toHaveURL(persistenceDocsPath);
    await expect(dialog).toHaveCount(0);
    await expect(visiblePanel(page, 'Docs')).toBeFocused();

    await browseDocsTrigger(page).click();
    dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    // The phone menu shows one level at a time; the "More" links sit one level up.
    await dialog.getByRole('button', { name: /All guides/ }).click();
    await dialog
      .getByRole('link', { name: 'Choosing an adapter', exact: true })
      .click();
    await expect(page).toHaveURL('/docs/choosing-an-adapter');
    await expect(dialog).toHaveCount(0);
    await expectMode(page, 'Docs');
    await expect(visiblePanel(page, 'Docs')).toBeFocused();
  });

  test('keeps section navigation and visible Search in mapped and unmapped mobile Docs context', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const path of [streamingDocsPath, unmappedDocsOnlyPath]) {
      await page.goto(path);
      await browseDocsTrigger(page).click();
      const dialog = page.getByRole('dialog', {
        name: 'Documentation control plane',
      });
      // The phone menu lists the current library's sections open, as headings rather than disclosures.
      await expect(
        dialog.getByRole('region', {
          name: path === streamingDocsPath ? 'Guides' : 'Getting Started',
          exact: true,
        })
      ).toBeVisible();
      await expect(dialog.getByRole('link', { name: path === streamingDocsPath ? 'Streaming' : 'Installation', exact: true })).toHaveAttribute('aria-current', 'page');
      await dialog.getByRole('button', { name: 'Search docs and API' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByRole('dialog', { name: 'Search documentation' })
      ).toBeVisible();
      await expect(
        page.getByRole('combobox', { name: 'Search documentation...' })
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('dialog', { name: 'Search documentation' })
      ).toHaveCount(0);
      await expect(browseDocsTrigger(page)).toBeFocused();
    }
  });

  test('preserves visible boundaries and focus in forced colors', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(streamingDocsPath);

    const run = modeButton(page, 'Run');
    await run.focus();
    const styles = await run.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        borderWidth: style.borderTopWidth,
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    });
    expect(Number.parseFloat(styles.borderWidth)).toBeGreaterThan(0);
    expect(styles.outlineStyle).not.toBe('none');
    expect(Number.parseFloat(styles.outlineWidth)).toBeGreaterThan(0);

    await run.click();
    await openUtility(page, 'Settings');
    const runtime = page.getByRole('button', { name: 'Runtime', exact: true });
    await expect(runtime).toBeVisible();
    await runtime.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(runtime).toBeFocused();
    const runtimeStyles = await runtime.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        borderWidth: style.borderTopWidth,
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    });
    expect(Number.parseFloat(runtimeStyles.borderWidth)).toBeGreaterThan(0);
    expect(runtimeStyles.outlineStyle).not.toBe('none');
    expect(Number.parseFloat(runtimeStyles.outlineWidth)).toBeGreaterThan(0);
  });

  test('removes mobile control-plane motion when reduced motion is requested', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The loader is on screen only while the runtime is still being
    // configured, so refuse the runtime frame itself. Match it by the session
    // params Run mode stamps on every runtime URL rather than by host: against
    // the deployed site the frame loads from the production runtime origin,
    // and a `localhost:4300` route lets it reach ready before the assertion.
    await page.route(
      (url) => url.searchParams.has('cockpit_cap'),
      (route) => route.abort()
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${streamingDocsPath}?mode=run`);
    await openUtility(page, 'Settings');

    const dialog = page.getByRole('dialog', {
      name: 'Documentation control plane',
    });
    await expect(dialog).toBeVisible();
    const motion = await dialog.evaluate((element) => {
      const panel = element.querySelector(
        '.workspace-mobile-control-plane-panel'
      );
      const overlayStyle = getComputedStyle(element);
      const panelStyle = panel ? getComputedStyle(panel) : null;
      return {
        overlayAnimation: overlayStyle.animationName,
        overlayTransition: overlayStyle.transitionDuration,
        panelAnimation: panelStyle?.animationName,
        panelTransition: panelStyle?.transitionDuration,
      };
    });
    const loader = dialog.locator('.workspace-runtime-status-loader');
    await expect(loader).toBeVisible();
    expect(
      await loader.evaluate(
        (element) => getComputedStyle(element).animationName
      )
    ).toBe('none');
    expect(motion).toEqual({
      overlayAnimation: 'none',
      overlayTransition: '0s',
      panelAnimation: 'none',
      panelTransition: '0s',
    });
  });
});
