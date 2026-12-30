import { test } from '@playwright/test';
import { checkLocalAnswer } from '../../answer-ui.e2e';
import { messageInput, sendButton } from './test-helpers';

test('Answer UI controls stay local on the ordinary bridge', async ({
  page,
}) => {
  await checkLocalAnswer(page, messageInput(page), sendButton(page), true);
});

test('the default mode treats the same answer as code', async ({ page }) => {
  await checkLocalAnswer(page, messageInput(page), sendButton(page), false);
});
