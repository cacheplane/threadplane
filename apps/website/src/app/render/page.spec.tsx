import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import Page, { metadata } from './page';
vi.mock('../../lib/analytics/client', () => ({
  track: vi.fn(),
  trackCtaClick: vi.fn(),
  trackExternalLinkClick: vi.fn(),
  trackWhitepaperDownloadClick: vi.fn(),
}));
describe('render landing page', () => {
  it('connects the SDK preview, setup, catalog and field report', () => {
    const { container } = render(<Page />);
    expect(metadata.title).toMatch(/Angular.*React/);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      Array.from(container.querySelectorAll('tp-render-product'), (el) =>
        el.getAttribute('data-part')
      )
    ).toEqual(['examples', 'catalog']);
    expect(container.querySelector('a[href="#get-started"]')).toBeTruthy();
    expect(container.querySelector('a[href="#components"]')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Get the field report' })
    ).toBeTruthy();
    expect(container.querySelector('iframe, a[href$=".pdf"]')).toBeNull();
  });
  it('links to both framework comparisons from the product page', async () => {
    render(<Page />);
    for (const framework of ['Angular', 'React']) {
      const link = screen.getByRole('link', {
        name: `json-render vs A2UI in ${framework}`,
      });
      expect(link.getAttribute('href')).toBe(
        `/docs/${framework.toLowerCase()}/render/concepts/json-render-vs-a2ui`
      );
    }
  });
});
