// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

const trackMock = vi.hoisted(() => vi.fn());
const writeTextMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const fetchMock = vi.hoisted(() => vi.fn());
const closeMock = vi.hoisted(() => vi.fn());
const presentationMock = vi.hoisted(() => ({ value: 'popover' as 'popover' | 'sheet' }));

vi.mock('../../lib/analytics/client', () => ({ track: trackMock }));
// The header menu itself (trigger, popup, keyboard order, dismissal) is covered
// by libs/workspace-react's workspace-toolbar.spec.tsx, and the two together by
// docs-index-shell.spec.tsx. Here the items run against the menu's contract.
vi.mock('@threadplane/workspace-react', () => ({
  useWorkspaceToolbarMenu: () => ({ close: closeMock, presentation: presentationMock.value }),
}));

beforeEach(() => {
  trackMock.mockClear();
  writeTextMock.mockClear();
  closeMock.mockClear();
  presentationMock.value = 'popover';
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, text: () => Promise.resolve('# Streaming\n\nbody') });
  Object.assign(navigator, { clipboard: { writeText: writeTextMock } });
  Object.assign(globalThis, { fetch: fetchMock });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const headings = [
  { id: 'overview', text: 'Overview', level: 2 as const },
  { id: 'details', text: 'Details', level: 3 as const },
];

async function open() {
  const { PageActions } = await import('./PageActions');
  render(
    <div role="menu">
      <PageActions
        documentPath="angular/langgraph/guides/streaming" source="angular/langgraph/guides/streaming.mdx"
        headings={headings}
      />
    </div>,
  );
}

async function openApi(sourceUrl?: string | null, outline?: boolean) {
  const { ApiPageActions } = await import('./PageActions');
  render(
    <div role="menu">
      <ApiPageActions
        markdownUrl="/api/markdown/api/angular/injectAgent"
        sourceUrl={sourceUrl}
        outline={outline}
      />
    </div>,
  );
}

const labels = () =>
  screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());

describe('PageActions', () => {
  it('renders menu items only: no trigger, tooltip or popup of its own', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /page actions/i })).toBeNull();
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(labels()).toEqual([
      'On this page',
      'Copy page as Markdown',
      'Open in ChatGPT',
      'View as Markdown',
      'Edit on GitHub',
    ]);
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item.querySelector('svg[aria-hidden="true"]'), item.textContent ?? '').toBeTruthy();
    }
  });

  it('copies raw Markdown from the route, fires analytics and keeps the menu open', async () => {
    await open();
    fireEvent.click(screen.getByRole('menuitem', { name: /copy page as markdown/i }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith('# Streaming\n\nbody'));
    expect(fetchMock).toHaveBeenCalledWith('/api/markdown/angular/langgraph/guides/streaming');
    expect(trackMock).toHaveBeenCalledWith(
      'docs:copy_code_click',
      expect.objectContaining({ surface: 'docs', cta_id: 'copy_page_markdown' }),
    );
    expect(await screen.findByRole('menuitem', { name: /copied/i })).toBeTruthy();
    expect(closeMock).not.toHaveBeenCalled();
  });

  it('shows "Copied" for two seconds, then offers the copy again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    fireEvent.click(screen.getByRole('menuitem', { name: /copy page as markdown/i }));
    expect(await screen.findByRole('menuitem', { name: 'Copied' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(screen.getByRole('menuitem', { name: 'Copied' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByRole('menuitem', { name: 'Copy page as Markdown' })).toBeTruthy();
  });

  it('keeps the menu usable and never reports success after copy failure', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });
    await open();
    fireEvent.click(screen.getByRole('menuitem', { name: /copy page as markdown/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole('menuitem', { name: /copied/i })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /copy page as markdown/i })).toBeTruthy();
    expect(writeTextMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
    expect(closeMock).not.toHaveBeenCalled();
  });

  it('focuses the wide table of contents from On this page and closes without refocusing the trigger', async () => {
    const toc = document.createElement('aside');
    toc.id = 'docs-on-this-page';
    toc.tabIndex = -1;
    Object.defineProperty(toc, 'getClientRects', { value: () => [{ width: 100 }] });
    document.body.append(toc);
    await open();

    fireEvent.click(screen.getByRole('menuitem', { name: /on this page/i }));
    expect(document.activeElement).toBe(toc);
    expect(closeMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledWith({ restoreFocus: false });
    expect(screen.queryByRole('menuitem', { name: 'Overview' })).toBeNull();
    toc.remove();
  });

  it('reveals heading links in the open menu when the wide TOC is unavailable', async () => {
    await open();
    const onThisPage = screen.getByRole('menuitem', { name: /on this page/i });
    expect(onThisPage.hasAttribute('aria-expanded')).toBe(false);
    fireEvent.click(onThisPage);
    expect(closeMock).not.toHaveBeenCalled();
    expect(onThisPage.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Overview' }).getAttribute('href')).toBe('#overview');
    expect(screen.getByRole('menuitem', { name: 'Details' }).getAttribute('href')).toBe('#details');
    expect(screen.getByRole('menuitem', { name: 'Details' }).getAttribute('data-level')).toBe('3');
    // The headings sit directly under the row that opened them.
    expect(labels().slice(0, 4)).toEqual(['On this page', 'Overview', 'Details', 'Copy page as Markdown']);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Overview' }));
    expect(closeMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledWith();
  });

  it('links to ChatGPT with the page URL, to the Markdown route and to GitHub edit, each in a new tab', async () => {
    await open();
    const chatgpt = screen.getByRole('menuitem', { name: /open in chatgpt/i }) as HTMLAnchorElement;
    expect(chatgpt.getAttribute('href')).toContain('https://chatgpt.com/?hints=search&q=');
    expect(chatgpt.getAttribute('href')).toContain(encodeURIComponent('https://threadplane.ai/docs/angular/langgraph/guides/streaming'));
    const markdown = screen.getByRole('menuitem', { name: 'View as Markdown' });
    expect(markdown.getAttribute('href')).toBe('/api/markdown/angular/langgraph/guides/streaming');
    const github = screen.getByRole('menuitem', { name: /edit on github/i }) as HTMLAnchorElement;
    expect(github.getAttribute('href')).toBe('https://github.com/cacheplane/threadplane/edit/main/apps/website/content/docs/angular/langgraph/guides/streaming.mdx');
    for (const link of [chatgpt, markdown, github]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it.each(['Open in ChatGPT', 'View as Markdown', 'Edit on GitHub'])(
    'closes the menu and returns focus to its trigger when "%s" is followed',
    async (name) => {
      await open();
      const link = screen.getByRole('menuitem', { name });
      link.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(link);
      expect(closeMock).toHaveBeenCalledTimes(1);
      expect(closeMock).toHaveBeenCalledWith();
    },
  );
});

describe('ApiPageActions', () => {
  it('offers the Markdown copy and view, and the source when the symbol has one', async () => {
    await openApi('https://github.com/cacheplane/threadplane/blob/abc/libs/angular/src/agent.ts#L12');
    expect(labels()).toEqual(['Copy page as Markdown', 'View as Markdown', 'View source']);
    const markdown = screen.getByRole('menuitem', { name: 'View as Markdown' });
    expect(markdown.getAttribute('href')).toBe('/api/markdown/api/angular/injectAgent');
    const source = screen.getByRole('menuitem', { name: 'View source' });
    expect(source.getAttribute('href')).toBe(
      'https://github.com/cacheplane/threadplane/blob/abc/libs/angular/src/agent.ts#L12',
    );
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toContain('noreferrer');
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item.querySelector('svg[aria-hidden="true"]'), item.textContent ?? '').toBeTruthy();
    }
  });

  it.each([null, undefined])('omits View source without a source URL (%s)', async (sourceUrl) => {
    await openApi(sourceUrl);
    expect(labels()).toEqual(['Copy page as Markdown', 'View as Markdown']);
  });

  it('leads with On this page and reads the outline from the rendered sections', async () => {
    const article = document.createElement('article');
    article.className = 'api-reference-detail';
    article.innerHTML =
      '<section id="overview"><h2>Overview</h2><section id="details"><h3>Details</h3>' +
      '<section><h4>Returns</h4></section></section></section>';
    document.body.append(article);
    onTestFinished(() => article.remove());
    await openApi(null, true);
    expect(labels()).toEqual(['On this page', 'Copy page as Markdown', 'View as Markdown']);
    const onThisPage = screen.getByRole('menuitem', { name: 'On this page' });
    fireEvent.click(onThisPage);
    expect(closeMock).not.toHaveBeenCalled();
    expect(onThisPage.getAttribute('aria-expanded')).toBe('true');
    expect(labels().slice(0, 4)).toEqual(['On this page', 'Overview', 'Details', 'Copy page as Markdown']);
    const member = screen.getByRole('menuitem', { name: 'Details' });
    expect(member.getAttribute('href')).toBe('#details');
    expect(member.getAttribute('data-level')).toBe('3');
    fireEvent.click(member);
    expect(closeMock).toHaveBeenCalledWith();
  });

  it('copies the API Markdown route with the docs copy logic', async () => {
    await openApi();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy page as Markdown' }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith('# Streaming\n\nbody'));
    expect(fetchMock).toHaveBeenCalledWith('/api/markdown/api/angular/injectAgent');
    expect(trackMock).toHaveBeenCalledWith(
      'docs:copy_code_click',
      expect.objectContaining({ surface: 'api', cta_id: 'copy_page_markdown' }),
    );
    expect(await screen.findByRole('menuitem', { name: 'Copied' })).toBeTruthy();
    expect(closeMock).not.toHaveBeenCalled();
  });

  it('words the Markdown link as the guides do', async () => {
    await openApi();
    expect(screen.getByRole('menuitem', { name: 'View as Markdown' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'View Markdown' })).toBeNull();
  });
});

describe('PageActions in a bottom sheet', () => {
  const labels = () =>
    Array.from(document.querySelectorAll('[data-workspace-toolbar-group-label]')).map(
      (label) => label.textContent,
    );

  it('lists the headings directly under an "On this page" label, before the page actions', async () => {
    presentationMock.value = 'sheet';
    await open();
    expect(screen.queryByRole('menuitem', { name: 'On this page' })).toBeNull();
    expect(labels()).toEqual(['On this page', 'Page']);
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());
    expect(names.slice(0, 2)).toEqual(['Overview', 'Details']);
    expect(names[2]).toBe('Copy page as Markdown');
    const [onThisPage, page] = Array.from(
      document.querySelectorAll('[data-workspace-toolbar-group-label]'),
    );
    expect(
      onThisPage.compareDocumentPosition(screen.getByRole('menuitem', { name: 'Overview' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      page.compareDocumentPosition(screen.getByRole('menuitem', { name: 'Copy page as Markdown' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(onThisPage.getAttribute('aria-hidden')).toBe('true');
  });

  it('names the outline list so its aria-hidden label is not the only name', async () => {
    presentationMock.value = 'sheet';
    await open();
    const group = screen.getByRole('group', { name: 'On this page' });
    expect(group.contains(screen.getByRole('menuitem', { name: 'Overview' }))).toBe(true);
  });

  it('labels the API actions "Page" and lists the outline only when there is one', async () => {
    presentationMock.value = 'sheet';
    await openApi(null, false);
    expect(labels()).toEqual(['Page']);
  });

  it('keeps the popover free of labels and the expandable row', async () => {
    await open();
    expect(labels()).toEqual([]);
    expect(screen.getByRole('menuitem', { name: 'On this page' })).toBeTruthy();
  });
});
