import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { installEmbeddedTheme } from './install-embedded-theme';

describe('installEmbeddedTheme', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('style');
  });

  it('applies the default theme immediately (dark)', () => {
    installEmbeddedTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
    // Verify a representative --ds-* var got set to the dark value
    expect(document.documentElement.style.getPropertyValue('--ds-canvas').trim()).toBe('#0b1622');
    expect(document.documentElement.style.getPropertyValue('--ds-accent').trim()).toBe('#FFAF00');
  });

  it('accepts a non-default initial theme', () => {
    installEmbeddedTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--ds-canvas').trim()).toBe('#fff');
  });

  it('posts tplane:theme-request to window.parent on call', () => {
    const spy = vi.spyOn(window.parent, 'postMessage');
    installEmbeddedTheme();
    expect(spy).toHaveBeenCalledWith({ type: 'tplane:theme-request' }, '*');
  });

  it('updates theme on tplane:theme message receipt', () => {
    installEmbeddedTheme();
    window.dispatchEvent(
      new MessageEvent('message', { data: { type: 'tplane:theme', theme: 'light' } })
    );
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--ds-canvas').trim()).toBe('#fff');
    expect(document.documentElement.style.getPropertyValue('--ds-accent').trim()).toBe('#15253E');
  });

  it('ignores malformed messages', () => {
    installEmbeddedTheme();
    window.dispatchEvent(
      new MessageEvent('message', { data: { type: 'tplane:theme', theme: 'banana' } })
    );
    expect(document.documentElement.dataset.theme).toBe('dark'); // unchanged
  });

  it('ignores unrelated message types', () => {
    installEmbeddedTheme();
    window.dispatchEvent(
      new MessageEvent('message', { data: { type: 'something-else', theme: 'light' } })
    );
    expect(document.documentElement.dataset.theme).toBe('dark'); // unchanged
  });
});

describe('installEmbeddedTheme starting theme', () => {
  const listeners: Array<(event: { matches: boolean }) => void> = [];
  const mockSystem = (dark: boolean) => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: dark,
      addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.push(listener),
    })));
  };

  beforeEach(() => {
    listeners.length = 0;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('style');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('follows the system preference standalone', () => {
    mockSystem(false);
    installEmbeddedTheme();
    expect(document.documentElement.dataset.theme).toBe('light');
    listeners.forEach((listener) => listener({ matches: true }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('prefers the ?theme URL parameter over the system preference', () => {
    mockSystem(true);
    window.history.replaceState(null, '', '/?theme=light');
    installEmbeddedTheme();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(listeners).toHaveLength(0);
  });

  it('ignores an unknown ?theme value', () => {
    mockSystem(false);
    window.history.replaceState(null, '', '/?theme=banana');
    installEmbeddedTheme();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('stops following the system once a tplane:theme message arrives', () => {
    mockSystem(false);
    installEmbeddedTheme();
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'tplane:theme', theme: 'light' } }));
    listeners.forEach((listener) => listener({ matches: true }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('starts dark inside an iframe whatever the system preference', () => {
    mockSystem(false);
    const parent = { postMessage: vi.fn() } as unknown as Window;
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent);
    installEmbeddedTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'tplane:theme-request' }, '*');
  });
});
