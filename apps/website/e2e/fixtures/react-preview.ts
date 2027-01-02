import { expect, type Page } from '@playwright/test';
import { documentationModes } from './workspace-controls';

export async function hydrated(page: Page, mode: 'docs' | 'code' | 'run') {
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true',
    { timeout: 15_000 }
  );
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-workspace-mode',
    { docs: 'Docs', code: 'Code', run: 'Run' }[mode]
  );
}

export const runTitles = {
  directRun:
    'a direct React run link mounts an empty conversation without creating a thread',
  history:
    'history preserves the mounted React owner and unsent draft without runtime requests',
  reload: 'reload clears an unsent React draft without runtime requests',
};

// Register each callback in its own spec so Playwright keeps the file and describe scope.
export function previewChecks(
  reactRoute: string,
  emptyRun: (page: Page, draft?: string) => Promise<void>,
  observations: WeakMap<Page, { requests: string[] }>
) {
  async function directRun({ page }: { page: Page }) {
    await page.goto(reactRoute + '?mode=run', {
      waitUntil: 'domcontentloaded',
    });
    await emptyRun(page);
  }

  async function fillDraft(page: Page, draft: string) {
    const message = page
      .frameLocator('iframe')
      .getByLabel('Message', { exact: true });
    await message.fill(draft);
    await expect(message).toHaveValue(draft);
  }

  async function history({ page }: { page: Page }) {
    await directRun({ page });
    const mountedFrame = await page.locator('iframe').elementHandle();
    await fillDraft(page, 'Unsent history draft');
    const before = [...(observations.get(page)?.requests ?? [])];
    await documentationModes(page)
      .getByRole('button', { name: 'Code', exact: true })
      .click();
    await hydrated(page, 'code');
    await expect(page).toHaveURL(/(?:\?|&)mode=code(?:&|$)/);
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await emptyRun(page, 'Unsent history draft');
    expect(
      await page
        .locator('iframe')
        .evaluate((frame, original) => frame === original, mountedFrame)
    ).toBe(true);
    expect(observations.get(page)?.requests).toEqual(before);
  }

  async function reload({ page }: { page: Page }) {
    await directRun({ page });
    const before = [...(observations.get(page)?.requests ?? [])];
    await fillDraft(page, 'Unsent reload draft');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await emptyRun(page);
    expect(observations.get(page)?.requests).toEqual(before);
  }

  return { directRun, history, reload };
}
