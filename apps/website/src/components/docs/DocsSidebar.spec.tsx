// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { galleryDirectory } from '../../lib/docs-config';
import galleries from '../../lib/docs-galleries.json';
import { DocsNavigation } from './DocsSidebar';

const route = vi.hoisted(() => ({ pathname: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));

const props = { activeLibrary: null, activeSection: '', activeSlug: '' };

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('DocsNavigation galleries', () => {
  it('keeps the directory link compact on library documentation pages', () => {
    route.pathname = '/docs/react/chat/getting-started/introduction';
    render(
      <DocsNavigation {...props} activeLibrary="chat" framework="react" />
    );
    const directory = screen.getByRole('link', {
      name: galleryDirectory.title,
    });
    expect(directory.getAttribute('href')).toBe(galleryDirectory.href);
    expect(directory.hasAttribute('aria-current')).toBe(false);
    expect(
      screen.queryByRole('group', { name: galleryDirectory.title })
    ).toBeNull();
  });

  it('places shared guides above all three galleries outside a library', () => {
    route.pathname = '/docs/react/getting-started/workbench';
    render(<DocsNavigation {...props} framework="react" />);
    const menu = within(
      screen.getByRole('navigation', { name: 'More documentation' })
    );
    expect(menu.getByRole('heading', { name: 'Get started' })).toBeTruthy();
    expect(
      menu.getAllByRole('link').map((link) => link.getAttribute('href'))
    ).toEqual([
      '/docs/react/getting-started/quickstart',
      route.pathname,
      '/docs/choosing-an-adapter',
      galleryDirectory.href,
      ...Object.values(galleries).map((gallery) => gallery.path),
    ]);
    expect(menu.getByRole('link', { current: 'page' }).textContent).toBe(
      'Learning workbench'
    );
  });

  it('shows the full group and moves the current page when changing galleries', () => {
    route.pathname = galleryDirectory.href;
    const onNavigate = vi.fn();
    const navigation = () => (
      <DocsNavigation
        {...props}
        resolveHref={(href) => href + '?mode=docs'}
        onNavigate={onNavigate}
      />
    );
    const { rerender } = render(navigation());
    const directory = screen.getByRole('link', {
      name: galleryDirectory.title,
    });
    expect(directory.getAttribute('aria-current')).toBe('page');
    const group = screen.getByRole('group', { name: galleryDirectory.title });
    expect(within(group).getAllByRole('link')).toHaveLength(
      Object.keys(galleries).length
    );
    for (const { path, title } of Object.values(galleries)) {
      const link = within(group).getByRole('link', { name: title });
      expect(link.getAttribute('href')).toBe(path + '?mode=docs');
      expect(link.hasAttribute('data-workspace-navigation-link')).toBe(true);
      link.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(link);
      route.pathname = path;
      rerender(navigation());
      const current = screen.getByRole('link', {
        current: 'page',
        name: title,
      });
      expect(current.hasAttribute('data-active')).toBe(true);
      expect(current.getAttribute('aria-expanded')).toBe('true');
    }
    expect(onNavigate).toHaveBeenCalledTimes(Object.keys(galleries).length);
  });

  it('opens the deep-linked group and reveals history changes after collapsing', () => {
    route.pathname = galleries.chat.path;
    window.history.replaceState(null, '', route.pathname + '#ToolActivity');
    render(<DocsNavigation {...props} />);
    const gallery = screen.getByRole('link', { current: 'page' });
    const activity = screen.getByRole('button', {
      name: 'Activity',
      expanded: true,
    });
    expect(within(activity).getByText('10')).toBeTruthy();
    expect(screen.getByRole('link', { current: 'location' }).textContent).toBe(
      'ToolActivity'
    );
    fireEvent.click(activity);
    expect(screen.queryByRole('link', { name: 'ToolActivity' })).toBeNull();
    fireEvent.click(gallery);
    expect(screen.queryByRole('button', { name: 'Activity' })).toBeNull();
    window.history.replaceState(null, '', route.pathname + '#ChatInput');
    fireEvent.popState(window);
    expect(
      screen.getByRole('button', { name: 'Featured', expanded: true })
    ).toBeTruthy();
    expect(screen.getByRole('link', { current: 'location' }).textContent).toBe(
      'ChatInput'
    );
  });

  it('keeps the active A2UI catalog in each component href', () => {
    route.pathname = galleries.a2ui.path;
    window.history.replaceState(
      { galleryFoundation: true },
      '',
      route.pathname + '#Foundation/Chips'
    );
    render(<DocsNavigation {...props} />);
    expect(screen.getByRole('link', { current: 'location' }).textContent).toBe(
      'Chips'
    );
    expect(
      screen.getByRole('link', { name: 'Switch' }).getAttribute('href')
    ).toBe(route.pathname + '#Foundation/Switch');
    window.history.replaceState(
      null,
      '',
      route.pathname + '#Basic/ChoicePicker'
    );
    fireEvent.popState(window);
    expect(screen.queryByRole('link', { name: 'Switch' })).toBeNull();
    expect(
      screen.getByRole('link', { current: 'location' }).getAttribute('href')
    ).toBe(route.pathname + '#Basic/ChoicePicker');
  });
});
