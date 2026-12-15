// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocsMobileMenu } from './DocsMobileMenu';
import { GITHUB_REPO_URL } from '../../lib/positioning';
import { DocsContextContent } from './DocsControlPlane';
import type { ApiIndex } from '../../lib/api-reference-model';
import { resetApiNavigationSymbols } from './api/api-navigation-symbols';
import { declarationsFor, loadStylesheet } from '../../styles/style-contract';

const route = vi.hoisted(() => ({ pathname: '/docs/api/angular/chat/ChatComponent' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

const index: ApiIndex = {
  schemaVersion: 1,
  undocumented: [],
  entrypoints: [
    {
      id: 'angular/chat',
      importPath: '@threadplane/angular/chat',
      packageName: '@threadplane/angular',
      project: 'angular',
      framework: 'angular',
      docLibrary: 'chat',
      version: '0.3.3',
      status: 'published',
    },
  ],
  symbols: [
    {
      name: 'ChatComponent',
      entrypointId: 'angular/chat',
      kind: 'Class',
      href: '/docs/api/angular/chat/ChatComponent',
      canonicalReference: 'angular/chat!ChatComponent:class',
      isDeprecated: false,
      summary: 'Angular conversation.',
    },
  ],
};
const apiContext = {
  entrypoints: index.entrypoints,
  symbols: index.symbols,
  activeHref: '/docs/api/angular/chat/ChatComponent',
};

beforeEach(() => {
  route.pathname = '/docs/api/angular/chat/ChatComponent';
  Element.prototype.scrollIntoView = vi.fn();
  resetApiNavigationSymbols();
});
afterEach(cleanup);

const base = { activeLibrary: null, activeSection: '', activeSlug: '' } as const;

describe('DocsMobileMenu', () => {
  it('opens on the API tab on an API page with no filter, shortcuts or scope outside the footer', () => {
    const { container } = render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    expect(screen.getByRole('tab', { name: 'API' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Guides' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('link', { name: 'ChatComponent' }).getAttribute('aria-current')).toBe('page');
    const footer = container.querySelector('footer.docs-mobile-menu-footer') as HTMLElement;
    for (const name of ['Filter exports', 'All APIs', 'API scope']) {
      const found = [
        ...screen.queryAllByLabelText(name),
        ...screen.queryAllByText(name),
      ].filter((el) => !footer.contains(el));
      expect(found, name).toEqual([]);
    }
    expect(within(footer).getByText('API scope')).toBeTruthy();
  });

  it('opens on the Guides tab on a guide page, at the level with the current page', () => {
    route.pathname = '/docs/angular/langgraph/guides/streaming';
    render(<DocsMobileMenu activeLibrary="langgraph" activeSection="guides" activeSlug="streaming" />);
    expect(screen.getByRole('tab', { name: 'Guides' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('link', { name: 'Streaming' }).getAttribute('aria-current')).toBe('page');
  });

  it('offers a single API reference link on a guide page', () => {
    route.pathname = '/docs/angular/langgraph/guides/streaming';
    render(<DocsMobileMenu activeLibrary="langgraph" activeSection="guides" activeSlug="streaming" />);
    fireEvent.click(screen.getByRole('tab', { name: 'API' }));
    expect(screen.getByRole('link', { name: 'API reference' }).getAttribute('href')).toBe('/docs/api');
  });

  it('switches to Guides with the library list and moves between tabs with arrow keys', () => {
    render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    const api = screen.getByRole('tab', { name: 'API' });
    fireEvent.keyDown(api, { key: 'ArrowLeft' });
    const guides = screen.getByRole('tab', { name: 'Guides' });
    expect(guides.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(guides);
    expect(screen.getByRole('button', { name: /^LangGraph/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /All guides/ })).toBeNull();
    fireEvent.keyDown(guides, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'API' }).getAttribute('aria-selected')).toBe('true');
  });

  it('labels the tablist Browse', () => {
    render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    expect(screen.getByRole('tablist', { name: 'Browse' })).toBeTruthy();
  });

  it('has the framework control and Talk to us on row one, then Demos, Pricing and GitHub', () => {
    const { container } = render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    const footer = container.querySelector('footer.docs-mobile-menu-footer') as HTMLElement;
    const primary = footer.querySelector('.docs-mobile-menu-footer-primary') as HTMLElement;
    const links = footer.querySelector('.docs-mobile-menu-footer-links') as HTMLElement;
    expect(primary.firstElementChild?.querySelector('[data-api-scope]')).not.toBeNull();
    const talk = within(primary).getByRole('link', { name: 'Talk to us' });
    expect(talk.getAttribute('href')).toBe('/contact');
    expect(talk.className).toContain('docs-mobile-menu-footer-cta');
    expect(within(links).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Demos',
      'Pricing',
      'GitHub',
    ]);
    expect(within(links).getByRole('link', { name: 'Demos' }).getAttribute('href')).toBe('/docs/examples');
    expect(within(links).getByRole('link', { name: 'Pricing' }).getAttribute('href')).toBe('/pricing');
    const github = within(links).getByRole('link', { name: 'GitHub' });
    expect(github.getAttribute('href')).toBe(GITHUB_REPO_URL);
    expect(github.getAttribute('target')).toBe('_blank');
    expect(github.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders the same footer structure on guide and API pages', () => {
    const shape = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('footer *'))
        .map((node) => node.className)
        .filter((name) => typeof name === 'string' && name.startsWith('docs-mobile-menu-footer'));
    const api = render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    const apiShape = shape(api.container);
    api.unmount();
    route.pathname = '/docs/angular/langgraph/guides/streaming';
    const guide = render(<DocsMobileMenu activeLibrary="langgraph" activeSection="guides" activeSlug="streaming" />);
    expect(shape(guide.container)).toEqual(apiShape);
  });

  it('scrolls the current export into view, centred, after the level renders', () => {
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    const current = screen.getByRole('link', { name: 'ChatComponent' });
    expect(spy).toHaveBeenCalledWith({ block: 'center' });
    expect(spy.mock.contexts).toContain(current);
  });

  it('names the level heading as an h2 and points aria-controls only at rendered panels', () => {
    const { container } = render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    expect(container.querySelector('h3')).toBeNull();
    expect(container.querySelector('.api-navigation-header h2[data-api-panel-title]')).not.toBeNull();
    for (const tab of screen.getAllByRole('tab')) {
      const controls = tab.getAttribute('aria-controls');
      expect(controls && container.ownerDocument.getElementById(controls), tab.textContent ?? '').toBeTruthy();
    }
  });

  it('hands the search trigger to the host', () => {
    const onSearchHandoff = vi.fn();
    render(<DocsMobileMenu {...base} apiContext={apiContext} onSearchHandoff={onSearchHandoff} />);
    fireEvent.click(screen.getByRole('button', { name: 'Search docs and API' }));
    expect(onSearchHandoff).toHaveBeenCalledTimes(1);
  });

  it('closes on a destination and footer link but not on tabs or drilling', () => {
    const onNavigate = vi.fn();
    render(<DocsMobileMenu {...base} apiContext={apiContext} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Guides' }));
    fireEvent.click(screen.getByRole('button', { name: /^LangGraph/ }));
    fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'API' }));
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'ChatComponent' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link', { name: 'Pricing' }));
    fireEvent.click(screen.getByRole('link', { name: 'GitHub' }));
    fireEvent.click(screen.getByRole('link', { name: 'Talk to us' }));
    expect(onNavigate).toHaveBeenCalledTimes(4);
  });

  it('renders no export filter when drilling an API library', () => {
    render(<DocsMobileMenu {...base} apiContext={{ ...apiContext, activeHref: '/docs/api' }} />);
    expect(screen.queryByLabelText('Filter exports')).toBeNull();
  });
});

describe('DocsContextContent phone menu', () => {
  it('renders the phone menu when asked and keeps the sidebar otherwise', () => {
    route.pathname = '/docs/angular/langgraph/guides/streaming';
    const { container, rerender } = render(
      <DocsContextContent activeLibrary="langgraph" activeSection="guides" activeSlug="streaming" mobile phoneMenu />
    );
    expect(container.querySelector('[data-docs-mobile-menu]')).not.toBeNull();
    expect(container.querySelector('[data-docs-navigation]')).toBeNull();
    rerender(<DocsContextContent activeLibrary="langgraph" activeSection="guides" activeSlug="streaming" mobile />);
    expect(container.querySelector('[data-docs-mobile-menu]')).toBeNull();
    expect(container.querySelector('[data-docs-navigation]')).not.toBeNull();
  });
});

describe('phone menu stylesheet contract', () => {
  const css = loadStylesheet('docs-reading-navigation.css');

  it('keeps touch targets at 44px and the footer clear of the home indicator', () => {
    expect(declarationsFor(css, ".docs-mobile-menu-tabs [role='tab']")).toMatch(/min-height:\s*44px/);
    expect(declarationsFor(css, '.docs-mobile-row')).toMatch(/min-height:\s*44px/);
    expect(declarationsFor(css, '.docs-mobile-back')).toMatch(/min-height:\s*44px/);
    expect(declarationsFor(css, '.docs-mobile-menu-footer')).toMatch(/env\(safe-area-inset-bottom\)/);
  });

  it('lets only the panel scroll so the footer stays pinned', () => {
    expect(declarationsFor(css, '.docs-mobile-menu-panel')).toMatch(/overflow-y:\s*auto/);
    expect(declarationsFor(css, '.docs-mobile-menu')).toMatch(/overflow:\s*hidden/);
  });

  it('pins the back row and level heading to the top of the scrolling panel', () => {
    for (const selector of ['.docs-mobile-back', '.docs-mobile-menu [data-mobile] .api-navigation-header']) {
      const rules = declarationsFor(css, selector);
      expect(rules, selector).toMatch(/position:\s*sticky/);
      expect(rules, selector).toMatch(/top:\s*0/);
      expect(rules, selector).toMatch(/background:\s*var\(--color-bg\)/);
    }
  });

  it('bounds the upward footer menus by the space above the footer', () => {
    const rules = declarationsFor(css, '.docs-mobile-menu-footer .docs-sidebar-lib-menu');
    expect(rules).toMatch(/max-height:\s*calc\(100dvh/);
    expect(rules).toMatch(/overflow-y:\s*auto/);
  });

  it('lays out two 44px footer rows with a filled primary and plain links', () => {
    expect(declarationsFor(css, '.docs-mobile-menu-footer-primary')).toMatch(/grid-template-columns/);
    expect(declarationsFor(css, '.docs-mobile-menu-footer-cta')).toMatch(/background:\s*var\(--color-accent\)/);
    expect(declarationsFor(css, '.docs-mobile-menu-footer-links > a')).toMatch(/min-height:\s*44px/);
    expect(declarationsFor(css, '.docs-mobile-menu-footer-links > a')).not.toMatch(/background:\s*var\(--site-hover\)/);
  });

  it('turns level transitions off under reduced motion', () => {
    const block = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.docs-mobile-level\[data-direction\][\s\S]*animation:\s*none/);
  });
});
