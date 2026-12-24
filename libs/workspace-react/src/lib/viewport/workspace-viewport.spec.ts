/** @vitest-environment jsdom */
import { expect, it, vi } from 'vitest';
import { acquireWorkspaceViewport } from './workspace-viewport';

it.each([
  { rootHeight: 714, pageTop: 0, offsetTop: 0, expected: '' },
  { rootHeight: 800, pageTop: 0, offsetTop: 0, expected: '714px' },
  { rootHeight: 714, pageTop: 9, offsetTop: 0, expected: '714px' },
  { rootHeight: 714, pageTop: 0, offsetTop: 9, expected: '714px' },
])('syncs only mismatched viewport geometry after layout (%o)', ({
  rootHeight, pageTop, offsetTop, expected,
}) => {
  const height = vi.fn(() => 714);
  const viewport = Object.assign(new EventTarget(), {
    pageTop,
    offsetTop,
    scale: 1,
  });
  Object.defineProperty(viewport, 'height', { get: height });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('CSS', { supports: () => true });
  let notify!: (entries: { contentRect: { height: number } }[]) => void;
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe = observe;
      disconnect = disconnect;
    }
  );

  const release = acquireWorkspaceViewport(document);
  const readHeight = () =>
    document.documentElement.style.getPropertyValue(
      '--workspace-viewport-height'
    );
  try {
    expect(observe).toHaveBeenCalledWith(document.documentElement);
    expect(height).not.toHaveBeenCalled();
    notify([{ contentRect: { height: rootHeight } }]);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(readHeight()).toBe(expected);
    const style = document.documentElement.style;
    expect(style.getPropertyValue('--workspace-viewport-page-top')).toBe(
      expected ? `${pageTop}px` : ''
    );
    expect(style.getPropertyValue('--workspace-viewport-offset-top')).toBe(
      expected ? `${offsetTop}px` : ''
    );
    height.mockReturnValue(377);
    viewport.dispatchEvent(new Event('resize'));
    expect(readHeight()).toBe('377px');
    height.mockReturnValue(714);
    viewport.dispatchEvent(new Event('resize'));
    expect(readHeight()).toBe('714px');
    release();
    expect(readHeight()).toBe('');
    disconnect.mockClear();
    const cancel = acquireWorkspaceViewport(document);
    cancel();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(height).toHaveBeenCalledTimes(3);
  } finally {
    release();
    vi.unstubAllGlobals();
  }
});
