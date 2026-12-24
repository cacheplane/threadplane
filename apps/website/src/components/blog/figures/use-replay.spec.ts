// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useReplay } from './use-replay';

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('useReplay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts with everything shown and never advances on its own', () => {
    const { result } = renderHook(() => useReplay(4));
    expect(result.current.shown).toBe(4);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.shown).toBe(4);
    expect(result.current.playing).toBe(false);
  });

  it('replays one turn at a time', () => {
    const { result } = renderHook(() => useReplay(3, 700));
    act(() => result.current.replay());
    expect(result.current.shown).toBe(1);
    expect(result.current.playing).toBe(true);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current.shown).toBe(2);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current.shown).toBe(3);
    expect(result.current.playing).toBe(false);
  });

  it('jumps to the end when the reader prefers reduced motion', () => {
    mockReducedMotion(true);
    const { result } = renderHook(() => useReplay(3));
    act(() => result.current.replay());
    expect(result.current.shown).toBe(3);
    expect(result.current.playing).toBe(false);
  });

  it('leaves one state when replay is pressed twice quickly', () => {
    const { result, unmount } = renderHook(() => useReplay(3, 700));
    act(() => result.current.replay());
    act(() => vi.advanceTimersByTime(100));
    act(() => result.current.replay());
    expect(result.current.shown).toBe(1);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current.shown).toBe(2);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current.shown).toBe(3);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops its timer on unmount', () => {
    const { result, unmount } = renderHook(() => useReplay(3, 700));
    act(() => result.current.replay());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
