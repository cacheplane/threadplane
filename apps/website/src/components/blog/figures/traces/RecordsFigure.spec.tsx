// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RecordsFigure } from './RecordsFigure';

const views = () => document.querySelectorAll('[data-records-view]');

describe('RecordsFigure', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('server-renders the chat view and its caption', () => {
    const html = renderToString(<RecordsFigure />).replaceAll('<!-- -->', '');
    expect(html).toContain('Figure 1.');
    expect(html).toContain('The thread saved four.');
    expect(html).toContain('Find a flight to Portland after 6 pm.');
    expect(html).toContain('Book the 7:10 pm flight?');
    expect(html).toContain('data-records-view="saw"');
    expect(html).not.toContain('Call ID');
  });

  it('switches views with the arrow keys; the focused radio carries its hint, said once', () => {
    render(<RecordsFigure />);
    const saw = screen.getByRole('radio', { name: 'What I saw' });
    expect(saw.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(saw, { key: 'ArrowRight' });
    const saved = screen.getByRole('radio', {
      name: 'What we saved',
      description: '4 messages · 2 hidden by the chat',
    });
    expect(saved.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(saved);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
    fireEvent.keyDown(saved, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'What my code did', description: '8.0 s · 3 spans' }),
    );
    expect(screen.getByText('Retry for PDX')).toBeTruthy();
  });

  it('names each radio from its own figure when the figure appears twice', () => {
    render(
      <>
        <RecordsFigure />
        <RecordsFigure />
      </>,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(6);
    for (const radio of radios) {
      for (const attr of ['aria-labelledby', 'aria-describedby']) {
        const target = document.getElementById(radio.getAttribute(attr) ?? '');
        expect(target?.closest('.blog-records')).toBe(radio.closest('.blog-records'));
      }
    }
  });

  it('marks the messages the chat hid and tags c7 on both', () => {
    render(<RecordsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'What we saved' }));
    const rows = [...document.querySelectorAll('.blog-records-table tbody tr')];
    expect(rows.map((row) => row.getAttribute('data-hidden'))).toEqual(['false', 'true', 'true', 'false']);
    expect(rows[1].querySelector('.blog-records-call')?.textContent).toBe('c7');
    expect(rows[2].querySelector('.blog-records-call')?.textContent).toBe('c7');
  });

  it('shows the PDX itinerary after Approve', () => {
    render(<RecordsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(document.querySelector('.blog-records-itinerary')?.textContent).toContain('PDX, Portland, Oregon');
    expect(document.querySelector('.blog-records-itinerary')?.textContent).toContain('I wanted PWM.');
    const after = document.querySelector('.blog-records-itinerary')?.closest('.blog-chat-after');
    expect(after).not.toBeNull();
    expect(document.activeElement).toBe(after);
  });

  it('leaves one view and no timers when views switch during a replay', () => {
    const { unmount } = render(<RecordsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
    act(() => vi.advanceTimersByTime(300));
    fireEvent.click(screen.getByRole('radio', { name: 'What we saved' }));
    fireEvent.click(screen.getByRole('radio', { name: 'What I saw' }));
    act(() => vi.advanceTimersByTime(5000));
    expect(views()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
