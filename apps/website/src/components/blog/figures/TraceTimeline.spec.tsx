// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { TraceTimeline, formatDuration, type TraceSpan } from './TraceTimeline';

const attempts: TraceSpan[] = [
  { label: 'Search for PDX', ms: 5000, tone: 'fail', outcome: 'Timed out' },
  { label: 'Retry delay', ms: 500, tone: 'wait' },
  { label: 'Retry for PDX', ms: 1000, tone: 'ok', outcome: 'HTTP 200 · F42' },
];
const run: TraceSpan[] = [
  { label: 'Model requests the search', ms: 600, tone: 'model' },
  { label: 'search_flights · c7', ms: 6500, tone: 'code', children: attempts },
  { label: 'Model writes the reply', ms: 900, tone: 'model' },
];
const pins = [
  { atMs: 0, text: '15:04:00.600  GET /flights?to=PDX&after=18:00' },
  { atMs: 5500, text: '15:04:06.100  GET /flights?to=PDX&after=18:00' },
];

const bar = (label: string) =>
  screen.getByText(label).closest('.blog-trace-row')?.querySelector('.blog-trace-bar') as HTMLElement;
const visiblePins = () =>
  [...document.querySelectorAll('.blog-trace-pin')].filter((pin) => pin.getAttribute('data-visible') === 'true').length;

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce'), media: query }));
}

describe('TraceTimeline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('formats durations as seconds', () => {
    expect(formatDuration(600)).toBe('0.6 s');
    expect(formatDuration(6500)).toBe('6.5 s');
    expect(formatDuration(5000)).toBe('5 s');
    expect(formatDuration(8000)).toBe('8 s');
  });

  it('sizes bars by their share of the whole run', () => {
    render(<TraceTimeline label="Friday's run" spans={run} />);
    expect(bar('search_flights · c7').style.getPropertyValue('--span-share')).toBe('0.8125');
    expect(bar('search_flights · c7').style.getPropertyValue('--span-offset')).toBe('0.075');
  });

  it("lines a span's children up under it", () => {
    render(<TraceTimeline label="Friday's run" spans={run} />);
    expect(bar('Search for PDX').style.getPropertyValue('--span-offset')).toBe('0.075');
    expect(bar('Search for PDX').style.getPropertyValue('--span-share')).toBe('0.625');
    expect(bar('Retry for PDX').style.getPropertyValue('--span-offset')).toBe('0.7625');
    expect(screen.getByText('Search for PDX').closest('.blog-trace-row')?.getAttribute('data-depth')).toBe('1');
  });

  it('renders every span and its duration on the server', () => {
    const html = renderToString(<TraceTimeline label="Friday's run" spans={run} />);
    for (const label of ['Model requests the search', 'search_flights · c7', 'Retry delay', 'Model writes the reply']) {
      expect(html).toContain(label);
    }
    for (const duration of ['0.6 s', '6.5 s', '5 s', '0.9 s', '8 s']) expect(html).toContain(duration);
  });

  it('starts finished, with every pin showing', () => {
    render(<TraceTimeline label="Retry" spans={attempts} pins={pins} playable />);
    expect(visiblePins()).toBe(2);
  });

  it('reveals each pin when the marker passes it', () => {
    render(<TraceTimeline label="Retry" spans={attempts} pins={pins} playable />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(30));
    expect(visiblePins()).toBe(1);
    act(() => vi.advanceTimersByTime(3000));
    expect(visiblePins()).toBe(1);
    act(() => vi.advanceTimersByTime(500));
    expect(visiblePins()).toBe(2);
    expect(screen.getByRole('status').textContent).toContain('15:04:06.100');
  });

  it('shows every pin at once under reduced motion', () => {
    mockReducedMotion(true);
    render(<TraceTimeline label="Retry" spans={attempts} pins={pins} playable />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(visiblePins()).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves one state when Play, Reset and Play are pressed quickly', () => {
    const { unmount } = render(<TraceTimeline label="Retry" spans={attempts} pins={pins} playable />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(visiblePins()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(5000));
    expect(visiblePins()).toBe(2);
    expect(document.querySelector('.blog-trace')?.getAttribute('data-phase')).toBe('done');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts a fresh marker on every Play, even mid-playback', () => {
    render(<TraceTimeline label="Retry" spans={attempts} pins={pins} playable />);
    const marker = () => document.querySelector('.blog-trace-marker');
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(1000));
    const first = marker();
    expect(first).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(marker()).not.toBe(first);
    expect(visiblePins()).toBe(0);
  });
});
