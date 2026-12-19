// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared browser coverage for the authored examples.
import { exampleVisualChecks } from '../../../../shared/react-example-visual';
import { test, expect } from '@playwright/test';

exampleVisualChecks('/chat/debug/react/', 'cockpit-chat-debug-react');

for (const theme of ['light', 'dark'] as const) {
  test(`Debug shell follows the page theme: ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/chat/debug/react/');
    const header = page.locator('.ex-header');
    await expect(header).toHaveCSS('background-color', theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(21, 37, 62)');
    await expect(header).toHaveCSS('color', theme === 'light' ? 'rgb(10, 10, 10)' : 'rgb(245, 245, 245)');
    await expect(header).toHaveCSS('border-bottom-color', theme === 'light' ? 'rgb(231, 233, 237)' : 'rgba(255, 255, 255, 0.12)');
    await expect(page.locator('.tp-example__footer > [role="status"]')).toHaveCSS('color', theme === 'light' ? 'rgb(91, 98, 109)' : 'rgb(160, 160, 160)');
  });
}
