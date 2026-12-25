import type { Page } from '@playwright/test';

/**
 * Figure numbers whose content is wider than the figure. Figure bodies hide
 * overflow, so the page never scrolls sideways and the extra content is cut off.
 */
export async function clippedFigures(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('figure.blog-figure'))
      .filter((fig) => {
        const body = fig.querySelector<HTMLElement>('.blog-figure-body');
        return body !== null && body.scrollWidth > body.clientWidth;
      })
      .map((fig) => fig.querySelector('figcaption b')?.textContent ?? '?'),
  );
}
