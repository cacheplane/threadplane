// @vitest-environment jsdom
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
  it('copies prompt paragraphs without the highlighter’s blank-line padding', async () => {
    const { Pre } = await import('./CodeBlock');
    render(<Pre prompt>{'Build chat.\n \nTest Stop.'}</Pre>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    await screen.findByRole('button', { name: 'Copied' });
    expect(writeTextMock).toHaveBeenCalledWith('Build chat.\n\nTest Stop.');
    expect(trackMock.mock.calls).toEqual([
      ['docs:prompt_copied', { surface: 'docs', cta_id: 'copy_prompt' }],
    ]);
  });

  it('selects the prompt for manual copying if permission is denied', async () => {
    const { Pre } = await import('./CodeBlock');
    writeTextMock.mockRejectedValueOnce(new Error('blocked'));
    render(<Pre prompt>Build chat.</Pre>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    await screen.findByText('Copy the selected text manually.');
    expect(window.getSelection()?.toString()).toBe('Build chat.');
    expect(trackMock).not.toHaveBeenCalled();
  });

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
    expect(trackMock).toHaveBeenCalledWith('docs:code_copied', {
      surface: 'docs',
      cta_id: 'copy_code',
    });
  });

  it('records blog code separately and never sends the clipboard contents', async () => {
    const { Pre } = await import('./CodeBlock');
    render(<Pre chrome>private snippet</Pre>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await screen.findByRole('button', { name: 'Copied' });
    expect(trackMock.mock.calls).toEqual([
      ['blog:code_copied', { surface: 'blog', cta_id: 'copy_code' }],
    ]);
  });

  it('emits no success event when the browser blocks the write', async () => {
    const { Pre } = await import('./CodeBlock');
    writeTextMock.mockRejectedValueOnce(new Error('blocked'));
    render(<Pre>private snippet</Pre>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
    expect(trackMock).not.toHaveBeenCalled();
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

describe('Pre chrome', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n');

  it('adds a language bar and a gutter of 12 numbers to a 12-line block', async () => {
    const { Pre } = await import('./CodeBlock');
    const { container } = render(
      <Pre chrome data-language="ts" data-line-count="12">
        {twelve}
      </Pre>
    );
    expect(container.querySelector('.mdx-pre-bar')?.textContent).toContain('TypeScript');
    const gutter = container.querySelector('.mdx-pre-gutter');
    expect(gutter?.getAttribute('aria-hidden')).toBe('true');
    expect(gutter?.textContent?.split('\n')).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
  });

  it('leaves out the gutter on a block of three lines or fewer', async () => {
    const { Pre } = await import('./CodeBlock');
    const { container } = render(
      <Pre chrome data-language="bash" data-line-count="1">
        npm install
      </Pre>
    );
    expect(container.querySelector('.mdx-pre-bar')?.textContent).toContain('Shell');
    expect(container.querySelector('.mdx-pre-gutter')).toBeNull();
  });

  it('shows no language for plain text', async () => {
    const { Pre } = await import('./CodeBlock');
    const { container } = render(
      <Pre chrome data-language="text" data-line-count="5">
        {'a\nb\nc\nd\ne'}
      </Pre>
    );
    expect(container.querySelector('.mdx-pre-language')).toBeNull();
    expect(container.querySelector('.mdx-pre-gutter')).not.toBeNull();
  });

  it('keeps the docs markup without chrome', async () => {
    const { Pre } = await import('./CodeBlock');
    const { container } = render(
      <Pre data-language="ts" data-line-count="12">
        {twelve}
      </Pre>
    );
    const wrap = container.firstElementChild as HTMLElement;
    expect(wrap.className).toBe('mdx-pre-wrap');
    expect([...wrap.children].map((c) => c.tagName)).toEqual(['PRE', 'BUTTON']);
    expect(container.querySelector('.mdx-pre-bar, .mdx-pre-gutter')).toBeNull();
  });
});

