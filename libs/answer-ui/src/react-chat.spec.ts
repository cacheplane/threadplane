// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import type { AnswerUiPart } from './part-feed';
import { answerUi } from './react-chat';

// The renderer's file is not there.
vi.mock('./view/react.js', () => {
  throw TypeError('Failed to fetch dynamically imported module');
});
afterEach(cleanup);

test('a chat block whose renderer failed to load asks for a new page, and so does the next', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const onReload = vi.fn();
  const { render: draw } = answerUi({
    accepts: () => true,
    options: { loadRuntime: async () => ({}) as never, onReload },
  });
  const part: AnswerUiPart = {
    type: 'answer-ui',
    key: '0:0',
    index: 0,
    position: 0,
    epoch: 0,
    source: 'function Answer() {',
    phase: 'complete',
  };
  const labels = { incomplete: 'i', unavailable: 'u', retry: 'r' };
  const row = (id: string) =>
    createElement('div', { key: id }, draw({ part, message: { id }, labels }));
  const { rerender } = render(createElement('main', null, row('a')));
  const button = await screen.findByRole('button', { name: 'Reload page' });
  expect(screen.getByRole('status').textContent).toBe(
    'Part of this page did not load. Reload the page to use this interactive block.'
  );
  fireEvent.click(button);
  expect(onReload).toHaveBeenCalledOnce();
  rerender(createElement('main', null, row('a'), row('b')));
  expect(await screen.findAllByRole('button')).toHaveLength(2);
  // Told once, with the browser's own words.
  expect(said).toHaveBeenCalledOnce();
  expect(said.mock.calls[0][0]).toContain('the renderer did not load');
  expect(said.mock.calls[0][1]).toBeInstanceOf(Error);
});
