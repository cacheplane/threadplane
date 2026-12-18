import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declarationsFor, loadStylesheet } from '../../styles/style-contract';
import { DocsTOC } from './DocsTOC';

const headings = [
  { id: 'first', text: 'First', level: 2 as const },
  { id: 'second', text: 'Second', level: 2 as const },
];

const rectAt = (top: number): DOMRect =>
  ({
    top,
    bottom: top,
    left: 0,
    right: 0,
    width: 0,
    height: 0,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect);

describe('DocsTOC', () => {
  let secondTop = 250;

  beforeEach(() => {
    secondTop = 250;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('docs-workspace-article'))
          return rectAt(80);
        if (this.id === 'first') return rectAt(100);
        if (this.id === 'second') return rectAt(secondTop);
        return rectAt(0);
      }
    );
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains('docs-workspace-article') ? 400 : 0;
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits to measure the article until the outline becomes visible', () => {
    let resize: (width: number) => void;
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
        resize = (width) => callback([{ contentRect: { width } }]);
      }
      observe = vi.fn();
      disconnect = disconnect;
    });
    const { container, unmount } = render(
      <div className="docs-workspace-article">
        <h2 id="first">First</h2>
        <h2 id="second">Second</h2>
        <DocsTOC headings={headings} />
      </div>
    );
    const root = container.firstElementChild as HTMLElement;
    act(() => resize(0));
    fireEvent.scroll(root);
    expect(root.getBoundingClientRect).not.toHaveBeenCalled();

    act(() => resize(200));
    expect(container.querySelector('[data-active]')?.textContent).toBe('First');
    act(() => resize(0));
    secondTop = 160;
    fireEvent.scroll(root);
    expect(container.querySelector('[data-active]')?.textContent).toBe('First');
    act(() => resize(200));
    expect(container.querySelector('[data-active]')?.textContent).toBe('Second');
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it('tracks the reading line inside the nearest workspace article scroller', () => {
    const { container } = render(
      <div className="docs-workspace-article">
        <h2 id="first">First</h2>
        <h2 id="second">Second</h2>
        <DocsTOC headings={headings} />
      </div>
    );

    expect(
      screen.getByRole('link', { name: 'First' }).hasAttribute('data-active')
    ).toBe(true);
    secondTop = 160;
    act(() => {
      container.firstElementChild?.dispatchEvent(new Event('scroll'));
    });
    expect(
      screen.getByRole('link', { name: 'Second' }).hasAttribute('data-active')
    ).toBe(true);
  });

  it('keeps the clicked heading active until the reader scrolls', () => {
    const pair = [
      { id: 'properties', text: 'Properties', level: 2 as const },
      { id: 'member-a', text: 'memberA', level: 3 as const },
    ];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('docs-workspace-article'))
          return rectAt(80);
        return rectAt(this.id === 'properties' ? 60 : 90);
      }
    );
    const { container } = render(
      <div className="docs-workspace-article">
        <h2 id="properties">Properties</h2>
        <h3 id="member-a">memberA</h3>
        <DocsTOC headings={pair} />
      </div>
    );
    const root = container.firstElementChild as HTMLElement;
    const active = (name: string) =>
      screen.getByRole('link', { name }).hasAttribute('data-active');
    expect(active('memberA')).toBe(true);
    act(() => {
      screen.getByRole('link', { name: 'Properties' }).click();
    });
    act(() => {
      root.dispatchEvent(new Event('scroll'));
    });
    expect(active('Properties')).toBe(true);
    expect(active('memberA')).toBe(false);
    act(() => {
      root.dispatchEvent(new Event('wheel'));
      root.dispatchEvent(new Event('scroll'));
    });
    expect(active('memberA')).toBe(true);
  });

  describe('outline pin release', () => {
    const pair = [
      { id: 'properties', text: 'Properties', level: 2 as const },
      { id: 'member-a', text: 'memberA', level: 3 as const },
    ];
    const setup = (list = pair) => {
      vi.useFakeTimers();
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: HTMLElement) {
          if (this.classList.contains('docs-workspace-article'))
            return rectAt(80);
          return rectAt(this.id === 'properties' ? 60 : 90);
        }
      );
      const ui = (hs: typeof pair) => (
        <div className="docs-workspace-article">
          <h2 id="properties">Properties</h2>
          <h3 id="member-a">memberA</h3>
          <DocsTOC headings={hs} />
        </div>
      );
      const view = render(ui(list));
      const root = view.container.firstElementChild as HTMLElement;
      const active = (name: string) =>
        screen.getByRole('link', { name }).hasAttribute('data-active');
      const click = (init: MouseEventInit = {}) =>
        act(() => {
          fireEvent.click(screen.getByRole('link', { name: 'Properties' }), init);
        });
      const fire = (type: string, init?: KeyboardEventInit) =>
        act(() => {
          root.dispatchEvent(
            type === 'keydown' ? new KeyboardEvent(type, init) : new Event(type)
          );
        });
      return { ...view, ui, root, active, click, fire };
    };
    afterEach(() => vi.useRealTimers());

    it('holds the pin through the jump and releases it on a scroll after it settles', () => {
      const { active, click, fire } = setup();
      click();
      fire('scroll');
      act(() => void vi.advanceTimersByTime(100));
      fire('scroll');
      expect(active('Properties')).toBe(true);
      act(() => void vi.advanceTimersByTime(150));
      fire('scroll');
      expect(active('memberA')).toBe(true);
    });

    it('releases on touchmove and navigation keys, not on a letter key', () => {
      const { active, click, fire } = setup();
      click();
      fire('keydown', { key: 'a' });
      fire('scroll');
      expect(active('Properties')).toBe(true);
      fire('keydown', { key: 'PageDown' });
      expect(active('memberA')).toBe(true);
      click();
      fire('touchmove');
      expect(active('memberA')).toBe(true);
      expect(active('Properties')).toBe(false);
    });

    it('keeps the pin on wheel and touchmove inside the rail, releases them from the article', () => {
      const { active, click, root } = setup();
      const link = screen.getByRole('link', { name: 'memberA' });
      click();
      for (const type of ['wheel', 'touchmove']) {
        act(() => {
          link.dispatchEvent(new Event(type, { bubbles: true }));
        });
        expect(active('Properties'), type).toBe(true);
      }
      act(() => {
        root.querySelector('h3')?.dispatchEvent(new Event('wheel', { bubbles: true }));
      });
      expect(active('Properties')).toBe(false);
      expect(active('memberA')).toBe(true);
    });

    it('drops a pin whose heading left the outline', () => {
      const { active, click, rerender, ui } = setup();
      click();
      expect(active('Properties')).toBe(true);
      rerender(ui([pair[1]]));
      expect(active('memberA')).toBe(true);
    });

    it('does not pin on a modified click', () => {
      const { active, click } = setup();
      click({ metaKey: true });
      expect(active('Properties')).toBe(false);
      expect(active('memberA')).toBe(true);
    });

    it('removes its listeners on unmount', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { click, root, unmount } = setup();
      click();
      unmount();
      act(() => {
        root.dispatchEvent(new Event('wheel'));
        root.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(500);
      });
      expect(error).not.toHaveBeenCalled();
    });
  });

  it('falls back to window scrolling on legacy Docs pages', () => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 400,
    });
    secondTop = 250;
    render(
      <>
        <h2 id="first">First</h2>
        <h2 id="second">Second</h2>
        <DocsTOC headings={headings} />
      </>
    );

    expect(
      screen.getByRole('link', { name: 'First' }).hasAttribute('data-active')
    ).toBe(true);
    secondTop = 80;
    act(() => window.dispatchEvent(new Event('scroll')));
    expect(
      screen.getByRole('link', { name: 'Second' }).hasAttribute('data-active')
    ).toBe(true);
  });

  it('tracks headings that stream into the article after the rail hydrates', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)
    );
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    const { container } = render(
      <div className="docs-workspace-article">
        <article />
        <DocsTOC headings={headings} />
      </div>
    );
    expect(
      screen.getByRole('link', { name: 'First' }).hasAttribute('data-active')
    ).toBe(false);
    act(() => {
      container
        .querySelector('article')
        ?.insertAdjacentHTML(
          'beforeend',
          '<h2 id="first">First</h2><h2 id="second">Second</h2>'
        );
    });
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'First' }).hasAttribute('data-active')
      ).toBe(true)
    );
    secondTop = 160;
    act(() => container.firstElementChild?.dispatchEvent(new Event('scroll')));
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Second' }).hasAttribute('data-active')
      ).toBe(true)
    );
  });

  it('scrolls a long rail, not the article, to keep the current entry in view', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains('docs-workspace-article'))
          return rectAt(0);
        if (this.id === 'first') return rectAt(100);
        if (this.id === 'second') return rectAt(secondTop);
        // The rail shows 0-200; the second link sits below its fold.
        if (this.getAttribute('href') === '#second')
          return { ...rectAt(500), bottom: 520, height: 20 } as DOMRect;
        if (this.tagName === 'ASIDE')
          return { ...rectAt(0), bottom: 200, height: 200 } as DOMRect;
        return rectAt(0);
      }
    );
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.tagName === 'ASIDE' ? 200 : 400;
      }
    );
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const { container } = render(
      <div className="docs-workspace-article">
        <h2 id="first">First</h2>
        <h2 id="second">Second</h2>
        <DocsTOC headings={headings} />
      </div>
    );
    const rail = container.querySelector('aside') as HTMLElement;
    // The first link is already inside the rail's box.
    expect(rail.scrollTop).toBe(0);
    secondTop = 50;
    act(() => {
      container.firstElementChild?.dispatchEvent(new Event('scroll'));
    });
    expect(
      screen.getByRole('link', { name: 'Second' }).hasAttribute('data-active')
    ).toBe(true);
    // Centred: 500 - 0 - (200 - 20) / 2.
    expect(rail.scrollTop).toBe(410);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('uses its panel scroller without applying the global nav offset twice', () => {
    const declarations = declarationsFor(
      loadStylesheet('docs.css'),
      '.docs-toc'
    );

    expect(declarations).toMatch(/top:\s*0/);
    expect(declarations).toMatch(/max-height:\s*100%/);
    expect(declarations).not.toContain('var(--nav-h)');
  });
});
