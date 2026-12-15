// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocsMobileMenu } from './DocsMobileMenu';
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

  it('has Demos and Pricing links in the footer', () => {
    const { container } = render(<DocsMobileMenu {...base} apiContext={apiContext} />);
    const footer = container.querySelector('footer.docs-mobile-menu-footer') as HTMLElement;
    expect(within(footer).getByRole('link', { name: 'Demos' }).getAttribute('href')).toBe('/docs/examples');
    expect(within(footer).getByRole('link', { name: 'Pricing' }).getAttribute('href')).toBe('/pricing');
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
    expect(onNavigate).toHaveBeenCalledTimes(2);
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

  it('turns level transitions off under reduced motion', () => {
    const block = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.docs-mobile-level\[data-direction\][\s\S]*animation:\s*none/);
  });
});
