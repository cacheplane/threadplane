import { expect, type Page } from '@playwright/test';

/** Only the trigger for the current viewport is exposed to assistive technology. */
export const browseDocsTrigger = (page: Page) =>
  page.getByRole('button', { name: 'Browse docs', exact: true });

/** Framework narrative routes expose the same mode toolbar at every viewport. */
export const documentationModes = (page: Page) =>
  page.getByRole('navigation', { name: 'Documentation modes', exact: true });

export async function selectWorkspaceMode(
  page: Page,
  mode: 'Docs' | 'Run' | 'Code' | 'API'
) {
  // A development server draws its indicator over the first tab of the phone
  // tab bar. Hide it here so every spec that switches modes can tap that tab.
  await page.evaluate(() => {
    document
      .querySelectorAll<HTMLElement>('nextjs-portal')
      .forEach((portal) => {
        portal.style.setProperty('display', 'none', 'important');
      });
  });
  await documentationModes(page)
    .getByRole('button', {
      name: mode === 'Run' ? /^Run(?:,|$)/ : mode,
      exact: mode !== 'Run',
    })
    .click();
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-workspace-mode',
    mode
  );
}

export async function openWorkspaceTool(
  page: Page,
  tool: 'Activity' | 'Settings'
) {
  await page.getByRole('button', { name: 'Page and workspace tools', exact: true }).click();
  await page.getByRole('menuitem', {
    name: tool === 'Activity' ? /^Activity\b/ : tool,
    exact: tool !== 'Activity',
  }).click();
}

/**
 * Hides the development indicator, which only a development server renders.
 * It sits in the bottom left corner, over the first tab of the phone tab bar.
 */
export async function hideDevelopmentIndicator(page: Page) {
  await page.addInitScript(() => {
    const hide = () => {
      document
        .querySelectorAll<HTMLElement>('nextjs-portal')
        .forEach((portal) => {
          portal.style.setProperty('display', 'none', 'important');
        });
    };
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        hide();
        new MutationObserver(hide).observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      },
      { once: true }
    );
  });
}
