// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocsMobileGuides } from './DocsMobileGuides';
import { getFrameworkDocsConfig } from '../../lib/docs-config';
import galleries from '../../lib/docs-galleries.json';

const route = vi.hoisted(() => ({ pathname: '/docs/angular/langgraph/guides/streaming' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

const scrollIntoView = vi.fn();
beforeEach(() => {
  route.pathname = '/docs/angular/langgraph/guides/streaming';
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const props = {
  framework: 'angular' as const,
  activeLibrary: 'langgraph' as const,
  activeSection: 'guides',
  activeSlug: 'streaming',
};

describe('DocsMobileGuides', () => {
  it('opens at the level that contains the current page and scrolls it into view', () => {
    render(<DocsMobileGuides {...props} />);
    expect(screen.getByRole('button', { name: /All guides/ })).toBeTruthy();
    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe('Streaming');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts[0]).toBe(current[0]);
  });

  it('goes back to the library list and drills into a library', () => {
    render(<DocsMobileGuides {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
    expect(screen.queryByRole('button', { name: /All guides/ })).toBeNull();
    const libraries = getFrameworkDocsConfig('angular');
    expect(libraries.length).toBeGreaterThan(1);
    const row = screen.getByRole('button', { name: new RegExp(`^${libraries[0].title}`) });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: new RegExp('^LangGraph') }));
    fireEvent.click(row);
    expect(screen.getByRole('button', { name: /All guides/ })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /All guides/ }));
  });

  it('shows page counts on library rows', () => {
    render(<DocsMobileGuides {...props} activeLibrary={null} activeSection="" activeSlug="" />);
    const row = screen.getByRole('button', { name: /^LangGraph/ });
    expect(within(row).getByText(/^\d+$/)).toBeTruthy();
  });

  it('groups pages under section labels and tags every link for deferred navigation', () => {
    render(<DocsMobileGuides {...props} />);
    expect(document.querySelectorAll('[data-docs-mobile-section]').length).toBeGreaterThan(0);
    const links = screen.getAllByRole('link');
    expect(links.length).toBeGreaterThan(3);
    for (const link of links) expect(link.hasAttribute('data-workspace-navigation-link')).toBe(true);
  });

  it('calls onNavigate for a page link but not for drilling or going back', () => {
    const onNavigate = vi.fn();
    render(<DocsMobileGuides {...props} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
    fireEvent.click(screen.getByRole('button', { name: /^LangGraph/ }));
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Streaming' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('starts at the library list when there is no active library', () => {
    render(<DocsMobileGuides {...props} activeLibrary={null} activeSection="getting-started" activeSlug="quickstart" />);
    expect(screen.queryByRole('button', { name: /All guides/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^LangGraph/ })).toBeTruthy();
  });

  it('does not mark a same-named page in another library as current', () => {
    // Every library has getting-started/introduction.
    render(<DocsMobileGuides {...props} activeSection="getting-started" activeSlug="introduction" />);
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Chat/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Chat' })).toBeTruthy();
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(0);
  });

  describe('scroll position of the Browse panel', () => {
    const renderInPanel = (ui: React.ReactElement) => {
      const panel = document.createElement('div');
      panel.setAttribute('data-docs-mobile-scroller', '');
      document.body.appendChild(panel);
      render(ui, { container: panel });
      return panel;
    };
    afterEach(() => {
      document.querySelectorAll('[data-docs-mobile-scroller]').forEach((node) => node.remove());
    });

    it('starts a drilled-in level at the top and restores the list offset on the way back', () => {
      const panel = renderInPanel(
        <DocsMobileGuides {...props} activeLibrary={null} activeSection="" activeSlug="" />
      );
      panel.scrollTop = 120;
      fireEvent.click(screen.getByRole('button', { name: /^Chat/ }));
      expect(panel.scrollTop).toBe(0);
      panel.scrollTop = 300;
      scrollIntoView.mockClear();
      fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
      expect(panel.scrollTop).toBe(120);
      // The focused row is brought into view, without centring on the current page.
      const row = screen.getByRole('button', { name: /^Chat/ });
      expect(document.activeElement).toBe(row);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts).toEqual([row]);
    });

    it('only scrolls as far as needed to show the current guide', () => {
      const panel = renderInPanel(<DocsMobileGuides {...props} />);
      fireEvent.click(screen.getByRole('button', { name: /All guides/ }));
      panel.scrollTop = 80;
      scrollIntoView.mockClear();
      fireEvent.click(screen.getByRole('button', { name: /^LangGraph/ }));
      expect(panel.scrollTop).toBe(0);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('link', { name: 'Streaming' }));
    });
  });

  it('links to the shared galleries directory for either framework', () => {
    route.pathname = '/docs/galleries';
    render(<DocsMobileGuides {...props} framework="react" activeLibrary={null} />);
    const link = screen.getByRole('link', { name: 'Component galleries' });
    expect(link.getAttribute('href')).toBe(route.pathname);
    expect(link.getAttribute('aria-current')).toBe('page');
    const group = screen.getByRole('group', { name: 'Component galleries' });
    expect(within(group).getAllByRole('link').map(link => link.getAttribute('href')))
      .toEqual(Object.values(galleries).map(gallery => gallery.path));
  });

  it('reveals the current component and closes on a sibling gallery link', () => {
    route.pathname = galleries.a2ui.path;
    window.history.replaceState(null, '', route.pathname + '#Basic/AudioPlayer');
    const onNavigate = vi.fn();
    render(<DocsMobileGuides {...props} activeLibrary={null} onNavigate={onNavigate} />);
    const current = screen.getByRole('link', { current: 'location' });
    expect(current.textContent).toBe('AudioPlayer');
    expect(scrollIntoView.mock.contexts[0]).toBe(current);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    const sibling = screen.getByRole('link', { name: galleries.chat.title });
    expect(sibling.hasAttribute('data-workspace-navigation-link')).toBe(true);
    sibling.addEventListener('click', event => event.preventDefault());
    fireEvent.click(sibling);
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it('keeps the menu open for categories and modified clicks, then selects and closes once', () => {
    route.pathname = galleries.render.path;
    window.history.replaceState(null, '', route.pathname + '#BarChart');
    const onNavigate = vi.fn();
    render(<DocsMobileGuides {...props} activeLibrary={null} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Data' }));
    const link = screen.getByRole('link', { name: 'StatCard' });
    expect(link.hasAttribute('data-workspace-navigation-link')).toBe(false);
    expect(link.getAttribute('href')).toBe(route.pathname + '#StatCard');
    // Observe the native link after React handlers and stop jsdom navigation.
    let nativeClick = false;
    window.addEventListener('click', (event) => {
      nativeClick = !event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    fireEvent.click(link, { metaKey: true });
    expect(nativeClick).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#BarChart');
    fireEvent.click(link);
    expect(window.location.hash).toBe('#StatCard');
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it('marks the quickstart link when it is the current page', () => {
    route.pathname = '/docs/angular/getting-started/quickstart';
    render(<DocsMobileGuides {...props} activeLibrary={null} activeSection="getting-started" activeSlug="quickstart" />);
    expect(screen.getByRole('link', { name: 'Quickstart' }).getAttribute('aria-current')).toBe('page');
  });
});
