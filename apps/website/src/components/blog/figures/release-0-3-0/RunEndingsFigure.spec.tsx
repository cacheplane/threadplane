// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RunEndingsFigure } from './RunEndingsFigure';

const read = (key: string) =>
  document.querySelector(`[data-read="${key}"] dd`)?.textContent;
const event = () =>
  document.querySelector('.blog-endings-pane pre')?.textContent ?? '';

describe('RunEndingsFigure', () => {
  it('starts on a cancelled run', () => {
    render(<RunEndingsFigure />);
    expect(
      screen
        .getByRole('radio', { name: 'Cancelled' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(event()).toContain('"cancelled"');
    expect([read('status'), read('error'), read('outcome')]).toEqual([
      "'idle'",
      'undefined',
      "'aborted'",
    ]);
  });

  it('shows usage only on the finished run', () => {
    render(<RunEndingsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Finished' }));
    expect(read('usage')).toContain('totalTokens: 15');
    expect(read('outcome')).toBe("'success'");
    fireEvent.click(screen.getByRole('radio', { name: 'Paused for a person' }));
    expect(read('outcome')).toBe("'paused'");
    expect(read('usage')).toBe('undefined');
  });

  it('puts only RUN_ERROR, of these four endings, in the error state', () => {
    render(<RunEndingsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Failed' }));
    expect(event()).toContain('"RUN_ERROR"');
    expect(read('status')).toBe("'error'");
    expect(read('error')).toContain("kind: 'server'");
  });

  it('announces each choice once, in a status region', () => {
    render(<RunEndingsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Failed' }));
    expect(screen.getByRole('status').textContent).toBe(
      'Failed: status error, a retryable server error, the turn settles as error.'
    );
    expect(
      document.querySelectorAll('[aria-live], [role="status"]')
    ).toHaveLength(1);
  });

  it('states its point in the caption', () => {
    render(<RunEndingsFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. A cancelled run finishes without an error. Of these four endings, only RUN_ERROR puts the agent in its error state.'
    );
  });
});
