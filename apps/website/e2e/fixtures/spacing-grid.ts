import { covers, expect, test, type Page } from './website-test';

// The responsive specs own these grid visits at the same 900px height.
// The grid spec visits them at the remaining widths.
export const editorialRoutes = ['/about', '/blog', '/blog/threadplane-0-3-0', '/blog/ag-ui-vs-webmcp'];
export const docsEntryGridRoutes = ['/docs', '/docs/angular/chat/getting-started/quickstart'];
export const libraryRoutes = ['/chat', '/langgraph', '/ag-ui', '/render', '/a2ui', '/answer-ui'];
export const solutionSlugs = ['compliance', 'analytics', 'customer-support'];
export const solutionRoutes = ['/solutions', ...solutionSlugs.map(slug => `/solutions/${slug}`)];
export const responsiveWidths = [320, 375, 768, 1440];
export const footerWidths = [320, 375, 768, 1440, 1920];

function gridTitle(route: string, width: number) {
  return `grid spacing on ${route} at ${width}px`;
}

export function gridCoverage(routes: string[], width: number) {
  return { tag: '@spacing-grid', ...covers(...routes.map(route => gridTitle(route, width))) };
}

// Inspect the page after fonts settle and before interacting with its controls.
export async function expectGrid(page: Page, route: string, width: number) {
  await test.step(gridTitle(route, width), async () => {
    const audit = await page.evaluate(() => {
      const properties = [
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'row-gap', 'column-gap',
      ];
      const violations = new Set<string>();
      // Compact Angular navigation deliberately uses optical spacing outside
      // the site's 4px content grid. Pin those authored values rather than
      // exempting the toolbar/sidebar from the spacing audit altogether.
      const compact = '[data-docs-navigation-compact]';
      const opticalSpacing: [string, Record<string, number>][] = [
        // The windowed API sidebar reserves more room for its scrollable exports.
        [`${compact}:has(.api-reference-navigation) .docs-control-plane-search-trigger`, { 'margin-bottom': 12 }],
        [`${compact} .api-scope-picker .docs-sidebar-library`, { 'margin-bottom': 0 }],
        [`${compact} .docs-control-plane-search-trigger`, { 'padding-top': 10, 'padding-bottom': 10, 'margin-bottom': 22 }],
        [`${compact} [data-framework-selector] > label, ${compact} .docs-sidebar-picker-label`, { 'margin-bottom': 6, 'margin-left': 3 }],
        [`${compact} .docs-sidebar-lib-trigger`, { 'padding-top': 10, 'padding-bottom': 10 }],
        [`${compact} .docs-sidebar-library:not(.docs-framework-dropdown)`, { 'margin-bottom': 26 }],
        [`${compact} .docs-sidebar-section`, { 'margin-bottom': 10 }],
        [`${compact} .docs-sidebar-section-toggle, ${compact} .docs-sidebar-section-link, ${compact} .docs-sidebar-top-link`, { 'padding-right': 10, 'padding-left': 10 }],
        [`${compact} .docs-sidebar-section-links`, { 'padding-left': 9, 'margin-top': 3, 'margin-bottom': 6, 'margin-left': 10 }],
        [`${compact}:not([data-mobile]) .docs-sidebar-section-link`, { 'padding-top': 7, 'padding-bottom': 7 }],
        // Phones stack each tab's icon over its label with a 2px gap.
        ['[data-workspace-toolbar-mode]', window.innerWidth < 768
          ? { 'padding-top': 6, 'padding-bottom': 6, 'row-gap': 2, 'column-gap': 2, 'padding-left': 6, 'padding-right': 6 }
          : { 'padding-top': 6, 'padding-bottom': 6, 'row-gap': 7, 'column-gap': 7 }],
        ['[data-workspace-toolbar-context] ol, [data-workspace-toolbar-context] li', { 'row-gap': 10, 'column-gap': 10 }],
        // The phone header's 44px docs menu button pulls its 24px icon onto the page gutter.
        ...(window.innerWidth < 768 ? [
          ['.workspace-mobile-navigation-trigger', { 'margin-right': -10 }] as [string, Record<string, number>],
        ] : []),
      ];
      // Index the few optical exceptions once per page. Preserve the first
      // matching selector for each property when a control matches several.
      const exceptions = new Map<Element, Map<string, [string, number]>>();
      for (const [selector, values] of opticalSpacing) {
        for (const element of document.querySelectorAll(selector)) {
          let rules = exceptions.get(element);
          if (!rules) {
            rules = new Map();
            exceptions.set(element, rules);
          }
          for (const [property, value] of Object.entries(values)) {
            if (!rules.has(property)) rules.set(property, [selector, value]);
          }
        }
      }
      for (const element of document.querySelectorAll('body *')) {
        // Inline ink, glyphs and authored diagram coordinate systems are
        // optical geometry. Embedded apps have their own consumer styling.
        if (element.closest('svg, iframe, code, nextjs-portal, .marker-highlight, .tp-diagram-figure, .arch-figure')) continue;
        // Inline demos render the SDK's own styles. Audit the preview hosts,
        // controls and source panes, leaving the SDK-rendered children alone.
        if (element.matches('.pd-view .native *, .pd-view .tp-answer-ui-view *')) continue;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (!rect.width || !rect.height || style.visibility === 'hidden') continue;
        const typed = (element as Element & {
          computedStyleMap(): { get(name: string): { toString(): string } | undefined };
        }).computedStyleMap();
        const rules = exceptions.get(element);
        for (const property of properties) {
          const optical = rules?.get(property);
          const value = parseFloat(style.getPropertyValue(property));
          if (optical) {
            if (value !== optical[1]) {
              violations.add(`${optical[0]}: ${property}=${value}, expected ${optical[1]}`);
            }
            continue;
          }
          const authored = typed.get(property)?.toString() ?? '';
          if (authored === 'auto' || authored.includes('%')) continue;
          // 1px/2px rules and dense separators stay legal. Allow 0.08px of
          // browser rounding; this is not a text-baseline or width test.
          if (!Number.isFinite(value) || Math.abs(value) <= 2 ||
              Math.abs(value / 4 - Math.round(value / 4)) <= 0.02) continue;
          violations.add(`${element.getAttribute('data-ui') ?? element.className ?? element.tagName}: ${property}=${value}`);
        }
      }
      return { violations: [...violations], pageWidth: document.documentElement.scrollWidth };
    });
    expect(audit.violations, route).toEqual([]);
    expect(audit.pageWidth, route).toBe(width);
  });
}
