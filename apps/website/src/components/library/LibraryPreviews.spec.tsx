import { render, fireEvent, screen } from '@testing-library/react';
import { it, vi, expect } from 'vitest';
import A2ui from '../../app/a2ui/page';
import Answer from '../../app/answer-ui/page';
vi.mock('server-only', () => ({}));
vi.mock('../../lib/analytics/client', () => ({
  track: vi.fn(),
  trackCtaClick: vi.fn(),
  trackWhitepaperDownloadClick: vi.fn(),
}));
it.each([
  ['a2ui', A2ui],
  ['answer-ui', Answer],
] as const)(
  'synchronizes the %s previews and install instructions',
  (slug, Page) => {
    const { container } = render(<Page />);
    const demos = container.querySelectorAll('tp-' + slug + '-product');
    expect(demos).toHaveLength(2);
    for (const fw of ['React', 'Angular']) {
      fireEvent.click(screen.getByRole('button', { name: fw }));
      expect(
        Array.from(demos, (e) => e.getAttribute('data-framework'))
      ).toEqual([fw.toLowerCase(), fw.toLowerCase()]);
      expect(
        container.querySelector('#get-started pre')?.textContent
      ).toContain('@threadplane/' + fw.toLowerCase());
    }
    expect(container.querySelector('iframe')).toBeNull();
  }
);
