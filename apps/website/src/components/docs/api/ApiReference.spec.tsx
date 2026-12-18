import {
  fireEvent,
  render,
  screen,
  cleanup,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiIndexView } from './ApiIndexView';
import { ApiMarkdown } from './ApiMarkdown';
import { ApiNavigation } from './ApiNavigation';
import type { ApiIndex } from '../../../lib/api-reference-model';
import { resetApiNavigationSymbols } from './api-navigation-symbols';

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/api',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

const index: ApiIndex = {
  schemaVersion: 1,
  undocumented: [],
  entrypoints: [
    {
      id: 'react/chat',
      importPath: '@threadplane/react/chat',
      packageName: '@threadplane/react',
      project: 'react',
      framework: 'react',
      docLibrary: 'chat',
      version: '0.0.0',
      status: 'development',
    },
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
      name: 'Chat',
      entrypointId: 'react/chat',
      kind: 'Function',
      href: '/docs/api/react/chat/Chat',
      canonicalReference: 'react!Chat:function',
      isDeprecated: true,
      summary: 'React conversation.',
    },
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
afterEach(() => {
  cleanup();
  resetApiNavigationSymbols();
  vi.unstubAllGlobals();
});

function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: label, exact: true }));
  fireEvent.click(
    screen.getByRole('menuitemradio', { name: option, exact: true })
  );
}

describe('API reference UI', () => {
  it('shows the full match count immediately and replaces pending batches when the query changes', async () => {
    const symbols = Array.from({ length: 160 }, (_, i) => ({
      ...index.symbols[1],
      name: `Result${i}`,
      href: `/docs/api/angular/chat/Result${i}`,
    }));
    const { container } = render(<ApiIndexView index={{ ...index, symbols }} />);
    const input = screen.getByLabelText('Find an API');
    const rows = () => container.querySelectorAll('.api-reference-symbols li');
    fireEvent.change(input, { target: { value: '@threadplane' } });
    expect(screen.getByRole('status').textContent).toContain('160 APIs');
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().length).toBeLessThan(160);

    fireEvent.change(input, { target: { value: 'Result159' } });
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Result159' })).toBeTruthy();
    fireEvent.change(input, { target: { value: 'result' } });
    await waitFor(() => expect(rows()).toHaveLength(160));
    expect(rows()[159].querySelector('a')?.textContent).toBe('Result159');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(rows()).toHaveLength(0);
  });

  it('starts with compact entrypoint cards, including empty unpublished packages', () => {
    const { container } = render(
      <ApiIndexView index={{ ...index, symbols: [] }} />
    );
    expect(screen.getByRole('status').textContent).toContain('2 entrypoints');
    expect(
      container.querySelectorAll('.api-reference-entrypoint-card')
    ).toHaveLength(2);
    expect(
      screen
        .getByRole('link', { name: '@threadplane/react/chat' })
        .getAttribute('href')
    ).toBe('/docs/api/react/chat');
    expect(screen.getByText('Unpublished')).toBeTruthy();
    expect(screen.queryByText('v0.0.0')).toBeNull();
    expect(screen.getByText('v0.3.3')).toBeTruthy();
    expect(screen.getAllByText('0 exports')).toHaveLength(2);
    expect(screen.getAllByText(/Conversation components/)).toHaveLength(2);
  });

  it('filters entrypoint cards by scope, then searches exports and clears back to that scope', () => {
    render(<ApiIndexView index={index} />);
    choose('Framework', 'React');
    expect(
      screen.queryByRole('link', { name: '@threadplane/angular/chat' })
    ).toBeNull();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Find an API'), {
      target: { value: 'Chat' },
    });
    expect(screen.getByRole('link', { name: 'Chat' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('status').textContent).toContain('1 entrypoint');
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });

  it('keeps package routes as symbol lists and preserves the package when clearing', () => {
    render(<ApiIndexView index={index} entrypointId="angular/chat" />);
    expect(screen.getByRole('link', { name: 'ChatComponent' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Find an API'), {
      target: { value: 'missing' },
    });
    expect(screen.getByText('No APIs match these filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('link', { name: 'ChatComponent' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });

  it('shows exports for an import or kind selection without a name query', () => {
    render(<ApiIndexView index={index} />);
    choose('Import path', '@threadplane/react/chat');
    expect(screen.getByRole('link', { name: 'Chat' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'ChatComponent' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    choose('Kind', 'Class');
    expect(screen.getByRole('link', { name: 'ChatComponent' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });
  it('clears an unavailable kind when switching framework scope', () => {
    render(<ApiIndexView index={index} />);
    choose('Kind', 'Class');
    choose('Framework', 'React');
    expect(
      screen.getByRole('link', { name: '@threadplane/react/chat' })
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kind' }).textContent).toContain(
      'All kinds'
    );
  });
  it('clears an incompatible import when the framework changes', () => {
    render(<ApiIndexView index={index} />);
    choose('Import path', '@threadplane/angular/chat');
    choose('Framework', 'React');
    expect(
      screen.getByRole('link', { name: '@threadplane/react/chat' })
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import path' }));
    expect(
      screen.queryByRole('menuitemradio', { name: '@threadplane/angular/chat' })
    ).toBeNull();
  });

  it('exposes a mobile filter disclosure and resets a no-results search', () => {
    render(<ApiIndexView index={index} />);
    const toggle = screen.getByRole('button', { name: /^Filters/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Find an API'), {
      target: { value: 'missing' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      screen.getByRole('link', { name: '@threadplane/react/chat' })
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: '@threadplane/angular/chat' })
    ).toBeTruthy();
  });

  it('drills into one navigation window at a time and restores the originating button on Back', () => {
    const { container } = render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api"
      />
    );
    expect(container.querySelector('details')).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Chat (deprecated)' })
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Chat', exact: true }));
    fireEvent.click(
      screen.getByRole('button', {
        name: '@threadplane/react/chat',
        exact: true,
      })
    );
    expect(
      screen.getByRole('link', { name: 'Chat (deprecated)' })
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: '@threadplane/angular/chat', exact: true })
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Chat' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', {
        name: '@threadplane/react/chat',
        exact: true,
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back to libraries' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Chat', exact: true })
    );
  });

  it('opens the active export window directly and skips a redundant single-import level', () => {
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat/Chat"
      />
    );
    expect(
      screen
        .getByRole('link', { name: 'Chat (deprecated)' })
        .getAttribute('aria-current')
    ).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Back to libraries' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chat', exact: true }));
    expect(
      screen.getByRole('link', { name: 'Chat (deprecated)' })
    ).toBeTruthy();
  });

  describe('on a symbol page, which carries one import path', () => {
    // The Angular scope keeps shared import paths in reach of the sidebar.
    const entrypoints: ApiIndex['entrypoints'] = [
      ...index.entrypoints,
      {
        id: 'a2ui',
        importPath: '@threadplane/a2ui',
        packageName: '@threadplane/a2ui',
        project: 'a2ui',
        framework: 'shared',
        docLibrary: 'a2ui',
        version: '0.3.3',
        status: 'published',
      },
    ];
    const everySymbol = [
      ...index.symbols.map(({ name, entrypointId, href, isDeprecated }) => ({
        name,
        entrypointId,
        href,
        isDeprecated,
      })),
      {
        name: 'Surface',
        entrypointId: 'a2ui',
        href: '/docs/api/a2ui/Surface',
        isDeprecated: false,
      },
    ];
    const page = () =>
      render(
        <ApiNavigation
          entrypoints={entrypoints}
          symbols={everySymbol.filter(
            (symbol) => symbol.entrypointId === 'angular/chat'
          )}
          symbolsEntrypointId="angular/chat"
          activeHref="/docs/api/angular/chat/ChatComponent"
        />
      );

    it('lists its own exports without a request, then loads the others on browsing away', async () => {
      const fetcher = vi.fn(async () =>
        Response.json({ symbols: everySymbol })
      );
      vi.stubGlobal('fetch', fetcher);
      page();
      expect(
        screen
          .getByRole('link', { name: 'ChatComponent' })
          .getAttribute('aria-current')
      ).toBe('page');
      expect(screen.getByText('1 export')).toBeTruthy();
      expect(fetcher).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole('button', { name: 'Back to libraries' })
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledWith('/api/docs-api-symbols');
      fireEvent.click(
        screen.getByRole('button', { name: 'A2UI', exact: true })
      );
      await waitFor(() =>
        expect(
          screen
            .getByRole('link', { name: 'Surface' })
            .getAttribute('href')
        ).toBe('/docs/api/a2ui/Surface')
      );
      expect(screen.getByText('1 export')).toBeTruthy();
      expect(screen.queryByText('No exported declarations.')).toBeNull();
      // Its own import path still reads the page's data, with no new request.
      fireEvent.click(
        screen.getByRole('button', { name: 'Back to libraries' })
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Chat', exact: true })
      );
      expect(screen.getByRole('link', { name: 'ChatComponent' })).toBeTruthy();
      expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it('says so while another import path’s exports load, and when they do not', async () => {
      let fail!: () => void;
      const fetcher = vi.fn(
        () =>
          new Promise<Response>((_, reject) => {
            fail = () => reject(new Error('offline'));
          })
      );
      vi.stubGlobal('fetch', fetcher);
      page();
      fireEvent.click(
        screen.getByRole('button', { name: 'Back to libraries' })
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'A2UI', exact: true })
      );
      expect(screen.getByText('Loading exports…')).toBeTruthy();
      expect(screen.queryByText('No exported declarations.')).toBeNull();
      expect(
        screen
          .getByRole('link', { name: 'Overview of @threadplane/a2ui' })
          .getAttribute('href')
      ).toBe('/docs/api/a2ui');
      fail();
      await waitFor(() =>
        expect(screen.getByText('Exports unavailable')).toBeTruthy()
      );
      expect(
        screen.getByText(
          'The exports did not load. Open Overview to see them.'
        )
      ).toBeTruthy();
    });
  });

  it('filters only exports in the current import and clears an empty search', () => {
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat/Chat"
      />
    );
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Filter exports' }),
      { target: { value: 'missing' } }
    );
    expect(
      screen.queryByRole('link', { name: 'Chat (deprecated)' })
    ).toBeNull();
    expect(screen.getByText('No matching exports.')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Clear export search' })
    );
    expect(
      screen.getByRole('link', { name: 'Chat (deprecated)' })
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole('searchbox', { name: 'Filter exports' })
    );
    expect(screen.getByText('1 export')).toBeTruthy();
  });
  it('supports list keys without consuming text-editing keys and leaves branch navigation in the drawer', () => {
    const onNavigate = vi.fn();
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api"
        onNavigate={onNavigate}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Chat', exact: true }));
    const heading = screen.getByRole('heading', { name: 'Chat', exact: true });
    fireEvent.keyDown(heading, { key: 'End' });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: '@threadplane/angular/chat', exact: true })
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect(document.activeElement).toBe(
      screen.getByRole('button', {
        name: '@threadplane/react/chat',
        exact: true,
      })
    );
    fireEvent.click(document.activeElement as HTMLElement);
    const search = screen.getByRole('searchbox', { name: 'Filter exports' });
    search.focus();
    fireEvent.keyDown(search, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(search);
    expect(
      fireEvent.keyDown(
        screen.getByRole('link', { name: 'Chat (deprecated)' }),
        { key: 'ArrowLeft', altKey: true }
      )
    ).toBe(true);
    expect(
      screen.getByRole('searchbox', { name: 'Filter exports' })
    ).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('link', { name: 'Chat (deprecated)' }), {
      key: 'ArrowLeft',
    });
    expect(document.activeElement).toBe(
      screen.getByRole('button', {
        name: '@threadplane/react/chat',
        exact: true,
      })
    );
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('keeps an overview for empty imports', () => {
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={[]}
        activeHref="/docs/api/react/chat"
      />
    );
    expect(
      screen
        .getByRole('link', { name: 'Overview of @threadplane/react/chat' })
        .getAttribute('aria-current')
    ).toBe('page');
    expect(screen.getByText('No exported declarations.')).toBeTruthy();
  });

  it('reveals a newly selected symbol even when browsing another panel in the same package', () => {
    const view = render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back to libraries' }));
    view.rerender(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat/Chat"
      />
    );
    expect(
      screen
        .getByRole('link', { name: 'Chat (deprecated)' })
        .getAttribute('aria-current')
    ).toBe('page');
  });

  it('filters by framework and name while keeping deprecated development symbols visible', () => {
    render(<ApiIndexView index={index} />);
    choose('Framework', 'React');
    fireEvent.change(screen.getByLabelText('Find an API'), {
      target: { value: 'Chat' },
    });
    expect(screen.queryByRole('link', { name: 'ChatComponent' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Chat' }).getAttribute('href')
    ).toBe('/docs/api/react/chat/Chat');
    expect(screen.getByText('Unpublished')).toBeTruthy();
    expect(screen.getByText('Deprecated')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Find an API'), {
      target: { value: 'missing' },
    });
    expect(screen.getByText('No APIs match these filters.')).toBeTruthy();
  });

  it('uses generated entrypoints for navigation and marks the exact active symbol', () => {
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat/Chat"
      />
    );
    expect(
      screen
        .getByRole('link', { name: 'Chat (deprecated)', hidden: true })
        .getAttribute('aria-current')
    ).toBe('page');
    expect(
      screen
        .getByRole('link', { name: 'Overview of @threadplane/react/chat', hidden: true })
        .getAttribute('href')
    ).toBe('/docs/api/react/chat');
  });
  it('preserves frontend query state through API and guide navigation', () => {
    render(
      <ApiNavigation
        entrypoints={index.entrypoints}
        symbols={index.symbols}
        activeHref="/docs/api/react/chat/Chat"
        resolveHref={(href) => `${href}?frontend=react`}
      />
    );
    expect(
      screen
        .getByRole('link', { name: 'Guides and examples' })
        .getAttribute('href')
    ).toBe('/docs?frontend=react');
    expect(
      screen
        .getByRole('link', { name: 'Chat (deprecated)', hidden: true })
        .getAttribute('href')
    ).toBe('/docs/api/react/chat/Chat?frontend=react');
  });

  it('renders documentation Markdown without executing HTML or unsafe links', () => {
    const { container } = render(
      <ApiMarkdown
        source={
          '**Useful** [type](/docs/api/core/Message) [bad](javascript:alert%281%29)\n\n<script>alert(1)</script>'
        }
      />
    );
    expect(screen.getByText('Useful').tagName).toBe('STRONG');
    expect(
      screen.getByRole('link', { name: 'type' }).getAttribute('href')
    ).toBe('/docs/api/core/Message');
    expect(screen.queryByRole('link', { name: 'bad' })).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });
});
