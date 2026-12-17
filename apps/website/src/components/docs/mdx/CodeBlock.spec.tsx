// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const trackMock = vi.hoisted(() => vi.fn());
const writeTextMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('../../../lib/analytics/client', () => ({ track: trackMock }));
vi.mock('../../../lib/growth/website-collector', () => ({
  observeInstallCopy: vi.fn(),
}));

beforeEach(() => {
  trackMock.mockClear();
  writeTextMock.mockClear();
  Object.assign(navigator, { clipboard: { writeText: writeTextMock } });
});

describe('Pre copy button', () => {
  it('reports the docs surface on a guide page', async () => {
    const { Pre } = await import('./CodeBlock');
    render(<Pre>const a = 1;</Pre>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await screen.findByRole('button', { name: 'Copied' });
    expect(writeTextMock).toHaveBeenCalledWith('const a = 1;');
    expect(trackMock).toHaveBeenCalledWith('docs:copy_code_click', {
      surface: 'docs',
      cta_id: 'copy_code',
    });
  });

  it('keeps the API surface when the page unmounts during the clipboard write', async () => {
    const { Pre } = await import('./CodeBlock');
    const { unmount } = render(
      <article className="api-reference-page">
        <Pre>useAgent()</Pre>
      </article>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    unmount();
    expect(writeTextMock).toHaveBeenCalledWith('useAgent()');
    await waitFor(() =>
      expect(trackMock).toHaveBeenCalledWith('docs:copy_code_click', {
        surface: 'api',
        cta_id: 'copy_code',
      })
    );
  });
});
