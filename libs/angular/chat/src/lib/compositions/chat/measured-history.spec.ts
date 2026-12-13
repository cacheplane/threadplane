import { afterEach, describe, expect, it, vi } from 'vitest';
import { observeHistory } from './measured-history';

describe('measured history', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reserves individual fractional sizes, refreshes on reflow and releases removed rows', async () => {
    const list = document.createElement('chat-message-list');
    const scroll = document.createElement('div');
    scroll.append(list);
    const first = document.createElement('chat-message');
    const second = document.createElement('chat-message');
    const response = document.createElement('chat-message');
    response.dataset['current'] = 'true';
    list.append(first, second, response);
    const watched = new Set<Element>();
    let notify!: ResizeObserverCallback;
    vi.stubGlobal('CSS', { supports: () => true });
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { notify = callback; }
      observe(element: Element) { watched.add(element); }
      unobserve(element: Element) { watched.delete(element); }
      disconnect() { watched.clear(); }
    });
    const size = (target: Element, height: number, width = 600) => ({
      target, contentRect: { width, height },
    }) as ResizeObserverEntry;
    const report = (...entries: ResizeObserverEntry[]) => notify(entries, {} as ResizeObserver);
    const follow = vi.fn();
    const stop = observeHistory(list, follow);
    expect(watched.has(response)).toBe(false);
    expect(first.style.contentVisibility).toBeFalsy();
    report(size(list, 400), size(first, 38.125), size(second, 211.75));
    expect(first.style.containIntrinsicBlockSize).toBe('auto 38.125px');
    expect(second.style.containIntrinsicBlockSize).toBe('auto 211.75px');
    expect(first.style.contentVisibility).toBe('auto');
    report(size(list, 500));
    expect(follow).not.toHaveBeenCalled();
    expect(first.style.contentVisibility).toBe('auto');
    // A rewrapped row above the viewport pushes the visible row down.
    scroll.scrollTop = 100;
    first.getBoundingClientRect = () => ({ bottom: -3 }) as DOMRect;
    second.getBoundingClientRect = () => ({
      top: first.style.contentVisibility ? 12 : 52, bottom: 200,
    }) as DOMRect;
    report(size(list, 510, 320));
    expect(scroll.scrollTop).toBe(140);
    expect(follow).toHaveBeenCalledOnce();
    expect(first.style.contentVisibility).toBeFalsy();
    report(size(first, 78.25, 320));
    expect(first.style.containIntrinsicBlockSize).toBe('auto 78.25px');
    first.remove();
    response.dataset['current'] = 'false';
    list.append(response);
    await Promise.resolve();
    expect(watched.has(first)).toBe(false);
    expect(watched.has(response)).toBe(true);
    stop();
    expect(watched.size).toBe(0);
  });

  it('keeps natural layout when the browser cannot measure rows', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const list = document.createElement('chat-message-list');
    list.append(document.createElement('chat-message'));
    observeHistory(list, vi.fn())();
    expect(list.firstElementChild?.hasAttribute('style')).toBe(false);
  });
});
