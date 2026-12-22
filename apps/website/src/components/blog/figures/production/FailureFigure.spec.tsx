// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FailureFigure } from './FailureFigure';

const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const result = () => document.querySelector('.blog-failure-result')?.textContent ?? '';

describe('FailureFigure', () => {
  it('starts on a backend error that can be retried', () => {
    render(<FailureFigure />);
    expect(result()).toContain("'server'");
    expect(result()).toContain("true, 'retry'");
    expect(result()).toContain('The message and a Retry response button');
  });

  it('keeps the partial reply and offers no retry when the stream drops mid-reply', () => {
    render(<FailureFigure />);
    pick('The stream closes mid-reply');
    expect(result()).toContain("'interrupted'");
    expect(result()).toContain("false, 'none'");
    expect(result()).toContain('Trying again could repeat it.');
    expect(result()).toContain('Your message and the partial reply');
    expect(document.querySelector('.blog-failure-button')).toBeNull();
  });

  it('treats Stop as no error at all', () => {
    render(<FailureFigure />);
    pick('You press Stop');
    expect(result()).toContain("'aborted'");
    expect(result()).toContain('no error');
    expect(document.querySelector('.blog-failure-error')).toBeNull();
  });

  it('reports a 401 as auth', () => {
    render(<FailureFigure />);
    pick('The server answers 401');
    expect(result()).toContain("'auth'");
    expect(result()).toContain('Authentication failed. Check your credentials.');
  });
});
