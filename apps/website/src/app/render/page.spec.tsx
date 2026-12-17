import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import RenderPage from './page';
vi.mock('../../lib/analytics/client', () => ({
  track: vi.fn(),
  trackCtaClick: vi.fn(),
  trackExternalLinkClick: vi.fn(),
  trackWhitepaperDownloadClick: vi.fn(),
}));
// Next renders highlighted code on the server; use a synchronous stand-in in jsdom.
vi.mock('../../components/landing/render/RenderCodeShowcase', () => ({
  RenderCodeShowcase: () => null,
}));

describe('RenderPage', () => {
  it('keeps framework docs, media controls, and the gated report available', async () => {
    const { container } = render(await RenderPage());
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('link', { name: 'React docs' }).getAttribute('href')
    ).toBe('/docs/react/render/getting-started/quickstart');
    expect(
      screen.getByRole('link', { name: /View React code/ }).getAttribute('href')
    ).toBe('/docs/react/render/guides/specs?mode=code');
    expect(
      screen.getByRole('link', { name: 'Angular docs' }).getAttribute('href')
    ).toBe('/docs/angular/render/getting-started/introduction');
    expect(
      screen.queryByText(/source-build integration|React preview/i)
    ).toBeNull();
    expect(screen.getAllByRole('tablist')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Get the field report' })
    ).toBeTruthy();
    expect(container.querySelector('a[href$=".pdf"]')).toBeNull();
    expect(container.querySelector('[data-ui="eyebrow"]')).toBeNull();
  });
});
