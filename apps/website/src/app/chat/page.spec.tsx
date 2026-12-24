import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import ChatPage, { metadata } from './page';
vi.mock('../../lib/analytics/client', () => ({
  track: vi.fn(),
  trackCtaClick: vi.fn(),
  trackExternalLinkClick: vi.fn(),
  trackWhitepaperDownloadClick: vi.fn(),
}));
// Next renders highlighted code on the server; use a synchronous stand-in in jsdom.
vi.mock(
  '../../components/landing/chat-landing/ChatLandingCodeShowcase',
  () => ({ ChatLandingCodeShowcase: () => null })
);

describe('ChatPage', () => {
  it('uses static posters for decorative feature art without hidden playback controls', async () => {
    const { container } = render(await ChatPage());
    const posters = container.querySelectorAll(
      '.library-feature-art [aria-hidden="true"] img'
    );
    expect(Array.from(posters, (img) => img.getAttribute('src'))).toEqual([
      '/media/capabilities/visible-light.png',
      '/media/capabilities/reviewable-light.png',
    ]);
    expect(
      container.querySelector('.library-feature-art :is(video, button)')
    ).toBeNull();
  });

  it('pairs an Angular search result with a demo, setup and component reference', async () => {
    render(await ChatPage());
    expect(metadata.title).toBe('Angular AI Chat UI for LangGraph and AG-UI | Threadplane');
    expect(metadata.description).toMatch(/streaming AI chat.*Angular.*MIT.*backend/i);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Angular AI chat UI');
    expect(screen.getByRole('link', { name: 'Try the Angular demo' }).getAttribute('href'))
      .toBe('/docs/angular/chat/guides/generative-ui?mode=run');
    expect(screen.getByRole('link', { name: 'View the code' }).getAttribute('href'))
      .toBe('#chat-starter');
    expect(screen.getByRole('link', { name: 'ChatComponent reference' }).getAttribute('href'))
      .toBe('/docs/angular/chat/components/chat');
  });

  it('keeps framework docs, media controls, and the gated report available', async () => {
    const { container } = render(await ChatPage());
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('link', { name: 'React docs' }).getAttribute('href')
    ).toBe('/docs/react/chat/getting-started/quickstart');
    expect(
      screen.getByRole('link', { name: /View React code/ }).getAttribute('href')
    ).toBe('/docs/react/chat/guides/generative-ui?mode=code');
    expect(
      screen.getByRole('link', { name: 'Angular docs' }).getAttribute('href')
    ).toBe('/docs/angular/chat/getting-started/introduction');
    expect(
      screen.queryByText(/source-build integration|React preview/i)
    ).toBeNull();
    expect(screen.getAllByRole('tablist')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Get the field report' })
    ).toBeTruthy();
    expect(container.querySelector('a[href$=".pdf"]')).toBeNull();
    expect(container.querySelector('[data-ui="eyebrow"]')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Code' })).toBeNull();
    const live = screen.getByRole('link', { name: 'See it live' });
    expect(live.getAttribute('href')).toBe(
      '/docs/angular/chat/guides/generative-ui?mode=run'
    );
    expect(live.getAttribute('target')).toBeNull();
  });
});
