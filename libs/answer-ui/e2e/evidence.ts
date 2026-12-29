import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from 'playwright';

const folder = resolve(
  import.meta.dirname,
  '../../../output/playwright/answer-ui'
);

/**
 * Leaves what a page showed when its check failed, for a person who cannot
 * repeat it: CI uploads the folder. Call it before the page closes. It never
 * throws, so the reader gets the first failure and not one of these.
 */
export async function leaveEvidence(page: Page, name: string) {
  const file = resolve(
    folder,
    (page.context().browser()?.browserType().name() ?? 'browser') +
      '-' +
      name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  );
  try {
    await mkdir(folder, { recursive: true });
    await page.screenshot({ path: file + '.png', timeout: 5000 });
    await writeFile(file + '.html', await page.content());
    console.error('The page is in', file + '.png');
  } catch (error) {
    console.error('No picture of', name, String(error).split('\n')[0]);
  }
  try {
    const errors = (await page.pageErrors()).map(error => error.message);
    const messages = (await page.consoleMessages())
      .filter(message => message.type() === 'error')
      .map(message => message.text());
    for (const entry of [...new Set([...errors, ...messages])].slice(-10)) {
      console.error(name, entry.slice(0, 500));
    }
  } catch {
    // A crashed page may no longer have a console.
  }
}
