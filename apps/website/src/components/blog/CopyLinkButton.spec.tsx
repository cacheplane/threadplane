// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const track = vi.fn();
vi.mock('../../lib/analytics/client', () => ({ track: (...args: unknown[]) => track(...args) }));

import { CopyLinkButton } from './CopyLinkButton';

describe('CopyLinkButton', () => {
  const writeText = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(navigator, { clipboard: { writeText } });
    window.history.replaceState(null, '', '/blog/some-post#a-section');
  });
  afterEach(() => {
    vi.useRealTimers();
    writeText.mockClear();
    track.mockClear();
  });

  it('copies the post URL without the section hash and says so', async () => {
    render(<CopyLinkButton />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/blog/some-post`);
    expect(screen.getByRole('button').textContent).toContain('Link copied');
    expect(screen.getByRole('status').textContent).toBe('Link copied');
    expect(track).toHaveBeenCalledWith('blog:copy_link_click', { surface: 'blog' });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button').textContent).toContain('Copy link');
  });

  it('says so when the browser refuses the copy, and tracks nothing', async () => {
    writeText.mockImplementationOnce(() => Promise.reject(new Error('NotAllowedError')));
    render(<CopyLinkButton />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    });
    expect(screen.getByRole('button').textContent).toContain('Couldn’t copy');
    expect(screen.getByRole('status').textContent).toBe('Couldn’t copy the link');
    expect(track).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button').textContent).toContain('Copy link');
  });
});
