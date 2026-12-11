import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MessageVersions } from './index';

afterEach(cleanup);

function setup(index: number, count: number, disabled?: boolean) {
  const selected: number[] = [];
  const onSelect = (next: number) => selected.push(next);
  const view = render(
    <MessageVersions
      index={index}
      count={count}
      disabled={disabled}
      onSelect={onSelect}
    />
  );
  const previous = () =>
    view.getByRole('button', { name: 'Previous version' }) as HTMLButtonElement;
  const next = () =>
    view.getByRole('button', { name: 'Next version' }) as HTMLButtonElement;
  const label = () =>
    view.container.querySelector('.tp-message-versions__label')?.textContent;
  const status = () => view.getByRole('status');
  const rerender = (nextIndex: number, nextCount = count) =>
    view.rerender(
      <MessageVersions
        index={nextIndex}
        count={nextCount}
        onSelect={onSelect}
      />
    );
  return { view, previous, next, label, status, selected, rerender };
}

describe('MessageVersions', () => {
  it('shows "{n} of {N}" with named Previous and Next buttons in a group', () => {
    const { view, previous, next, label } = setup(1, 3);
    expect(label()).toBe('2 of 3');
    expect(view.getByRole('group', { name: 'Message versions' })).toBeTruthy();
    expect(previous().disabled).toBe(false);
    expect(next().disabled).toBe(false);
  });

  it('calls onSelect with the neighbouring 0-based index', () => {
    const { previous, next, selected } = setup(1, 3);
    fireEvent.click(previous());
    fireEvent.click(next());
    expect(selected).toEqual([0, 2]);
  });

  it('disables Previous on the first version and Next on the last', () => {
    const first = setup(0, 3);
    expect(first.previous().disabled).toBe(true);
    expect(first.next().disabled).toBe(false);
    cleanup();

    const last = setup(2, 3);
    expect(last.previous().disabled).toBe(false);
    expect(last.next().disabled).toBe(true);
  });

  it('disables both buttons, without hiding them, while disabled', () => {
    const { previous, next } = setup(1, 3, true);
    expect(previous().disabled).toBe(true);
    expect(next().disabled).toBe(true);
  });

  it('announces the version on screen in a polite live region after a change, not on mount', () => {
    const { status, label, rerender } = setup(1, 3);
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(status().textContent).toBe('');

    rerender(2);
    expect(label()).toBe('3 of 3');
    expect(status().textContent).toBe('Showing version 3 of 3');
  });
});
