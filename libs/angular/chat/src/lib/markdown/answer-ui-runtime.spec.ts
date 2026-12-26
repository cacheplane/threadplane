import { expect, it, vi } from 'vitest';
import { answerUiRuntime, loadAnswerUi } from './answer-ui-runtime';

// The file of the block host is not there.
vi.mock('@threadplane/angular/chat/answer-ui', () => {
  throw TypeError('Failed to fetch dynamically imported module');
});

it('says once that the code for interactive blocks did not load', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await loadAnswerUi();
  await loadAnswerUi();
  expect(answerUiRuntime()).toBeNull();
  expect(said).toHaveBeenCalledOnce();
  expect(said.mock.calls[0][0]).toContain('did not load');
  expect(said.mock.calls[0][1]).toBeInstanceOf(Error);
  said.mockRestore();
});
