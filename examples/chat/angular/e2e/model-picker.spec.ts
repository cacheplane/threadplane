import { test, expect } from '@playwright/test';
import {
  activeThreadIdFromUrl,
  messageInput,
  openDemo,
  sendButton,
  selectToolbarOption,
  toolbarSelect,
  waitForFinalAssistant,
} from './test-helpers';

test('model picker: configured models render, persist, and reach backend state', async ({
  page,
}) => {
  await openDemo(page, '/embed');

  const modelTrigger = toolbarSelect(page, 'Model');
  // Open the chat-select menu and assert the three model options are listed.
  // The menu renders in .chat-overlay-container (body portal), not inside
  // <chat-select>; only one select menu is open at a time here.
  await modelTrigger.click();
  const modelMenu = page.locator('.chat-overlay-container .chat-select__menu');
  await expect(modelMenu.locator('.chat-select__option')).toHaveText([
    'gpt-5.4',
    'gpt-5.4-mini',
    'gpt-5.4-nano',
  ]);
  // Close the menu (click trigger again) before continuing.
  await modelTrigger.click();

  await selectToolbarOption(page, 'Model', 'gpt-5.4-nano');
  await expect(modelTrigger).toHaveText(/gpt-5.4-nano/);

  await page.reload();
  await expect(toolbarSelect(page, 'Model')).toHaveText(/gpt-5.4-nano/);

  await page
    .locator('.demo-shell__segmented-button', { hasText: 'Popup' })
    .click();
  // Mode switch now preserves the non-default model knob in the URL
  // via queryParamsHandling: 'preserve' (knob round-trip work).
  await expect(page).toHaveURL(/\/popup\?.*model=gpt-5.4-nano/);
  await expect(toolbarSelect(page, 'Model')).toHaveText(/gpt-5.4-nano/);

  await page.goto('/embed');
  await messageInput(page).fill('say hi briefly');
  await sendButton(page).click();
  await waitForFinalAssistant(page);

  const threadId = await activeThreadIdFromUrl(page);
  expect(threadId).toBeTruthy();
  const state = await fetch(
    `http://localhost:2024/threads/${threadId}/state`
  ).then((r) => r.json() as Promise<{ values?: { model?: string } }>);
  expect(state.values?.model).toBe('gpt-5.4-nano');
});
