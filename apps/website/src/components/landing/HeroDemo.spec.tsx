// @vitest-environment jsdom
import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const trackCtaClickMock = vi.hoisted(() => vi.fn());
vi.mock('../../lib/analytics/client', () => ({ trackCtaClick: trackCtaClickMock, track: vi.fn() }));


type IOCallback = (entries: { isIntersecting: boolean }[]) => void;
let ioCallback: IOCallback | null = null;

function installEnv({ width = 1280, reduced = false }: { width?: number; reduced?: boolean } = {}) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: q.includes('reduce') ? reduced : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    media: q,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  class IO {
    constructor(cb: IOCallback) {
      ioCallback = cb;
    }
    observe() {
      /* the test drives the callback directly */
    }
    unobserve() {
      /* no-op */
    }
    disconnect() {
      /* no-op */
    }
  }
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = IO;
}

function frameReady(origin = 'https://demo.threadplane.ai') {
  fireEvent(window, new MessageEvent('message', { origin, data: { type: 'tplane-hero', state: 'ready' } }));
}

/** Replace the jsdom iframe's `contentWindow` with a spy we can assert on. */
function stubContentWindow(iframe: HTMLIFrameElement) {
  const postMessage = vi.fn();
  Object.defineProperty(iframe, 'contentWindow', { value: { postMessage }, configurable: true });
  return postMessage;
}

beforeEach(() => {
  vi.useFakeTimers();
  ioCallback = null;
  trackCtaClickMock.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('HeroDemo', () => {
  it('server-renders the poster eagerly with explicit dimensions and no iframe', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/screenshots/hero-walkthrough-poster.webp');
    expect(img.getAttribute('width')).toBe('1200');
    expect(img.getAttribute('height')).toBe('720');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.getAttribute('alt')).toBe(
      'Threadplane asks for approval before deleting three database backups older than 90 days.',
    );
    expect(container.querySelector('iframe')).toBeNull();
  });

  /**
   * The desktop poster shrunk into a ~348px phone stage is an unreadable
   * smudge, so a phone gets its own capture. Both sources have to reach the
   * markup, the <source> has to precede the <img> (a <picture> takes the FIRST
   * matching source, and an <img> that came first would win every time), and
   * the media query has to stay on the same 768px boundary as the stage's
   * portrait ratio in landing.css. Those two are the whole coupling, and both
   * are tied to the phone poster's 390x988 geometry: the poster is served
   * exactly where the stage is portrait, so `object-fit: cover` crops nothing.
   * MIN_AUTOPLAY_WIDTH used to be a third leg and is not one any more —
   * autoplay is width-independent and this boundary says nothing about it.
   */
  it('offers a phone-width poster source ahead of the desktop img', async () => {
    installEnv();
    const { HeroDemo, HERO_POSTER, HERO_POSTER_MOBILE, HERO_POSTER_MOBILE_MEDIA } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    const picture = container.querySelector('picture') as HTMLElement;
    expect(picture).toBeTruthy();
    const source = picture.querySelector('source') as HTMLSourceElement;
    expect(source.getAttribute('srcset')).toBe(HERO_POSTER_MOBILE);
    expect(HERO_POSTER_MOBILE).not.toBe(HERO_POSTER);
    expect(source.getAttribute('media')).toBe('(max-width: 767px)');
    expect(HERO_POSTER_MOBILE_MEDIA).toBe('(max-width: 767px)');
    // The 390x988 capture ships at 1.5x, matching the 195:494 stage ratio.
    // The recorder checks that the entire inventory fits at the approval pause.
    expect(source.getAttribute('width')).toBe('585');
    expect(source.getAttribute('height')).toBe('1482');
    expect([...picture.children].map((el) => el.tagName)).toEqual(['SOURCE', 'IMG']);
  });

  /**
   * Both posters are recorded artifacts, not build output, so a rename or a
   * lost file would ship a hero with a broken image and nothing would fail
   * until someone looked at the page.
   *
   * Mobile uses its own measured 195:494 frame to keep the backup table
   * legible. Its 36KB budget is independent of the desktop poster's size:
   * lower encoding quality and inspect the text before raising that ceiling.
   */
  const HERO_POSTER_MOBILE_MAX_BYTES = 36_000;

  it('ships both themes within the phone poster budget', async () => {
    const { HERO_POSTER, HERO_POSTER_MOBILE, HERO_POSTER_LIGHT, HERO_POSTER_MOBILE_LIGHT } = await import('./HeroDemo');
    const { resolveWebsiteDir } = await import('../../lib/website-dir');
    const { statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const sizeOf = (publicPath: string) =>
      statSync(join(resolveWebsiteDir(), 'public', publicPath)).size;
    expect(sizeOf(HERO_POSTER)).toBeGreaterThan(0);
    expect(sizeOf(HERO_POSTER_LIGHT)).toBeGreaterThan(0);
    for (const poster of [HERO_POSTER_MOBILE, HERO_POSTER_MOBILE_LIGHT]) {
      expect(sizeOf(poster)).toBeGreaterThan(0);
      expect(sizeOf(poster)).toBeLessThanOrEqual(HERO_POSTER_MOBILE_MAX_BYTES);
    }
  });

  /**
   * The poster is the LCP element on every viewport. Wrapping it in a
   * <picture> must not cost it its priority hints or its class, or the swap
   * buys legibility and pays for it in load time.
   */
  it('keeps the poster eager and high priority inside the picture', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    const img = container.querySelector('picture > img') as HTMLImageElement;
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.className).toBe('hero-demo-poster');
  });

  it('mounts the iframe when visible on desktop and reveals it on ready from the demo origin', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toBe('https://demo.threadplane.ai/hero');
    expect(iframe.getAttribute('title')).toBe('Threadplane live demo');
    expect(container.querySelector('[data-hero-demo]')?.getAttribute('data-state')).toBe('mounting');
    act(() => {
      frameReady();
    });
    expect(container.querySelector('[data-hero-demo]')?.getAttribute('data-state')).toBe('ready');
  });

  it('switches both poster sizes before play and keeps the same live frame on theme changes', async () => {
    installEnv({ reduced: true });
    const { HeroDemo, HERO_POSTER_LIGHT, HERO_POSTER_MOBILE_LIGHT, HERO_DEMO_ORIGIN } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => ioCallback?.([{ isIntersecting: true }]));
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(container.querySelector('img')?.getAttribute('src')).toBe(HERO_POSTER_LIGHT);
    expect(container.querySelector('source')?.getAttribute('srcset')).toBe(HERO_POSTER_MOBILE_LIGHT);
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play walkthrough' }));
    const frame = screen.getByTitle('Threadplane live demo') as HTMLIFrameElement;
    const post = stubContentWindow(frame);
    act(() => frameReady());
    expect(post).toHaveBeenLastCalledWith({ type: 'tplane-hero', visible: true, theme: 'light' }, HERO_DEMO_ORIGIN);
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(screen.getByRole('button', { name: 'Dark', pressed: true })).toBeTruthy();
    expect(container.querySelector('iframe')).toBe(frame);
    expect(post).toHaveBeenLastCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, HERO_DEMO_ORIGIN);
  });

  it('posts visible: true to the demo origin when the iframe loads', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    const post = stubContentWindow(iframe);
    act(() => {
      fireEvent.load(iframe);
    });
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, 'https://demo.threadplane.ai');
  });

  /**
   * A freshly created iframe's contentWindow is still `about:blank`, so posting
   * with the demo's target origin is dropped and logs a console error on every
   * single load. Nothing may be posted before the frame has navigated.
   */
  it('posts nothing to the frame before it has navigated', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    const post = stubContentWindow(iframe);
    act(() => {
      ioCallback?.([{ isIntersecting: false }]);
    });
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    expect(post).not.toHaveBeenCalled();
    // Guards the assertion above against passing vacuously on a dead spy.
    act(() => {
      fireEvent.load(iframe);
    });
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, 'https://demo.threadplane.ai');
  });

  /**
   * The frame re-announces `ready` until it hears a visibility message, so the
   * parent must answer EVERY announcement — that ack is what recovers the
   * handshake when the first post was lost.
   */
  it('re-posts the current visibility on every ready announcement', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const post = stubContentWindow(container.querySelector('iframe') as HTMLIFrameElement);
    act(() => {
      frameReady();
    });
    // A `ready` proves the frame navigated, so the ack lands with no load event.
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, 'https://demo.threadplane.ai');

    post.mockClear();
    act(() => {
      frameReady();
    });
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, 'https://demo.threadplane.ai');
  });

  it('pauses the mounted demo during installation, including late ready messages', async () => {
    installEnv();
    const { HeroDemo, HERO_DEMO_ORIGIN } = await import('./HeroDemo');
    const { container, rerender } = render(<HeroDemo />);
    act(() => ioCallback?.([{ isIntersecting: true }]));
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    const post = stubContentWindow(frame);
    fireEvent.load(frame);

    rerender(<HeroDemo paused />);
    const paused = { type: 'tplane-hero', visible: false, theme: 'dark' };
    expect(post).toHaveBeenLastCalledWith(paused, HERO_DEMO_ORIGIN);
    post.mockClear();
    act(() => frameReady());
    expect(post).toHaveBeenLastCalledWith(paused, HERO_DEMO_ORIGIN);

    rerender(<HeroDemo />);
    expect(container.querySelector('iframe')).toBe(frame);
    expect(post).toHaveBeenLastCalledWith({ ...paused, visible: true }, HERO_DEMO_ORIGIN);
  });

  it('ignores ready from a foreign origin and falls back after the timeout', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    act(() => {
      frameReady('https://evil.example');
    });
    expect(container.querySelector('[data-hero-demo]')?.getAttribute('data-state')).toBe('mounting');
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(container.querySelector('[data-hero-demo]')?.getAttribute('data-state')).toBe('fallback');
    expect(screen.getByRole('link', { name: /Open the live demo/ }).getAttribute('href')).toBe(
      'https://demo.threadplane.ai',
    );
  });

  it('keeps posting visibility to the frame after the ready timeout drops it into fallback', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    const post = stubContentWindow(iframe);
    act(() => {
      fireEvent.load(iframe);
    });
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(container.querySelector('[data-hero-demo]')?.getAttribute('data-state')).toBe('fallback');
    post.mockClear();
    act(() => {
      ioCallback?.([{ isIntersecting: false }]);
    });
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: true, theme: 'dark' }, 'https://demo.threadplane.ai');
  });

  /**
   * Reduced motion is the ONLY thing that still holds the iframe back, and a
   * phone is where it matters most — the stage is portrait and the replay
   * fills it.
   * The suite's other reduced-motion test runs at the default 1280, so without
   * this one nothing covers reduce at phone width.
   */
  it('shows Play walkthrough under reduced motion at phone width, and mounts on click', async () => {
    installEnv({ width: 390, reduced: true });
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    expect(container.querySelector('iframe')).toBeNull();
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Play walkthrough' }));
    });
    expect(container.querySelector('iframe')).toBeTruthy();
    expect(trackCtaClickMock).toHaveBeenCalledWith(expect.objectContaining({ cta_id: 'hero_demo_play' }));
  });

  /**
   * The change this guards: MIN_AUTOPLAY_WIDTH is 0, so a phone autoplays. The
   * poster is a capture displayed at ~0.86 scale while a live iframe lays out
   * at the stage's real width, so mobile autoplay is a legibility win, not just
   * motion. Restoring any width floor would fail here.
   */
  it('autoplays the iframe at phone width when motion is allowed', async () => {
    installEnv({ width: 390 });
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    expect(container.querySelector('iframe')).toBeNull();
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    expect(container.querySelector('iframe')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play walkthrough' })).toBeNull();
  });

  it('shows Play walkthrough under reduced motion', async () => {
    installEnv({ reduced: true });
    const { HeroDemo } = await import('./HeroDemo');
    render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    expect(screen.getByRole('button', { name: 'Play walkthrough' })).toBeTruthy();
  });

  it('tracks takeover and replay once per frame state message', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    act(() => {
      frameReady();
    });
    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: 'https://demo.threadplane.ai',
          data: { type: 'tplane-hero', state: 'live' },
        }),
      );
    });
    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: 'https://demo.threadplane.ai',
          data: { type: 'tplane-hero', state: 'replay' },
        }),
      );
    });
    expect(trackCtaClickMock).toHaveBeenCalledWith(expect.objectContaining({ cta_id: 'hero_demo_takeover' }));
    expect(trackCtaClickMock).toHaveBeenCalledWith(expect.objectContaining({ cta_id: 'hero_demo_replay' }));
  });

  it('forwards visibility to the frame with the demo origin', async () => {
    installEnv();
    const { HeroDemo } = await import('./HeroDemo');
    const { container } = render(<HeroDemo />);
    act(() => {
      ioCallback?.([{ isIntersecting: true }]);
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    const post = stubContentWindow(iframe);
    act(() => {
      frameReady();
    });
    act(() => {
      ioCallback?.([{ isIntersecting: false }]);
    });
    expect(post).toHaveBeenCalledWith({ type: 'tplane-hero', visible: false, theme: 'dark' }, 'https://demo.threadplane.ai');
  });
});
