// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { answerUi, type AnswerUiPart } from './react-chat';

// Keep the first download in flight across mounts and retries.
const file = vi.hoisted(() => {
  let arrive!: () => void;
  const pending = new Promise<void>((done) => { arrive = done; });
  return { pending, arrive, loads: 0 };
});
vi.mock('./view/react.js', async () => {
  file.loads++;
  await file.pending;
  return { AnswerUiBlock: ({ part }: { part: AnswerUiPart }) => part.source };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('a stalled renderer offers another bounded wait for the same file', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const loadRuntime = vi.fn(async () => ({}) as never);
  const slot = answerUi({ options: { loadRuntime }, labels: { retry: 'Wait again' } });
  expect(file.loads).toBe(0);
  expect(loadRuntime).not.toHaveBeenCalled();
  const row = (source: string) => createElement(StrictMode, null, slot.render({
    part: {
      type: 'answer-ui', key: '0:0', index: 0, position: 0,
      epoch: 0, phase: 'streaming', source,
    },
    message: { id: 'a' },
    labels: { incomplete: 'i', unavailable: 'Unavailable', retry: 'Retry' },
  }));
  const { rerender, container } = render(row('first'));
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  advance(29_999);
  rerender(row('latest'));
  expect(container.querySelector('[aria-busy=true]')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  advance(1);
  expect(screen.getByRole('status').textContent).toBe('Unavailable');
  const retry = () => screen.getByRole('button', { name: 'Wait again' });
  retry().focus();
  fireEvent.click(retry());
  expect(container.textContent).toBe('Loading interactive block');
  const start = document.activeElement;
  expect(container.contains(start)).toBe(true);
  expect(start?.getAttribute('tabindex')).toBe('-1');
  advance(30_000);
  const elsewhere = render(createElement('input')).getByRole('textbox');
  elsewhere.focus();
  fireEvent.click(retry());
  expect(document.activeElement).toBe(elsewhere);
  advance(30_000);
  retry().focus();
  const other = render(row('removed'));
  other.unmount();
  await act(async () => {
    file.arrive();
    await vi.dynamicImportSettled();
  });
  expect(container.textContent).toBe('latest');
  expect(document.activeElement).toBe(start);
  expect(file.loads).toBe(1);
  expect(loadRuntime).toHaveBeenCalledOnce();
  advance(1); // Flush the input's deferred selection events.
  expect(vi.getTimerCount()).toBe(0);
});
