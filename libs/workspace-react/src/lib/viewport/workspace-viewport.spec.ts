/** @vitest-environment jsdom */
import { expect, it, vi } from 'vitest';
import { acquireWorkspaceViewport } from './workspace-viewport';

it('waits for layout before reading geometry and keeps resize updates live', () => {
  const height = vi.fn(() => 714);
  const viewport = Object.assign(new EventTarget(), {
    pageTop: 0,
    offsetTop: 0,
    scale: 1,
  });
  Object.defineProperty(viewport, 'height', { get: height });
  vi.stubGlobal('visualViewport', viewport);
  let notify!: () => void;
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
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
    notify();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(readHeight()).toBe('714px');
    height.mockReturnValue(377);
    viewport.dispatchEvent(new Event('resize'));
    expect(readHeight()).toBe('377px');
    release();
    expect(readHeight()).toBe('');
    disconnect.mockClear();
    const cancel = acquireWorkspaceViewport(document);
    cancel();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(height).toHaveBeenCalledTimes(2);
  } finally {
    release();
    vi.unstubAllGlobals();
  }
});
