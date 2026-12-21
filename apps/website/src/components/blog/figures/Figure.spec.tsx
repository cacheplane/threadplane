// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Figure } from './Figure';

describe('Figure', () => {
  it('renders the number and the caption', () => {
    render(
      <Figure number={2} caption="The retry is where the time went.">
        <p>body</p>
      </Figure>,
    );
    const figure = screen.getByRole('figure', { name: /Figure 2\. The retry is where the time went\./ });
    expect(figure.querySelector('.blog-figure-body p')?.textContent).toBe('body');
  });

  it('accepts a caption with inline code', () => {
    render(
      <Figure number={5} caption={<>Send each call through <code>runSearch</code>.</>}>
        <p>body</p>
      </Figure>,
    );
    expect(screen.getByRole('figure').querySelector('figcaption code')?.textContent).toBe('runSearch');
  });

  it.each([undefined, '', '   '])('fails without a caption (%j)', (caption) => {
    expect(() =>
      render(
        <Figure number={3} caption={caption as string}>
          <p>body</p>
        </Figure>,
      ),
    ).toThrow('Figure 3 needs a caption.');
  });

  it('defaults to the text width', () => {
    render(
      <Figure number={1} caption="c">
        <p>body</p>
      </Figure>,
    );
    expect(screen.getByRole('figure').getAttribute('data-width')).toBe('text');
  });

  it('reserves the height it is given', () => {
    render(
      <Figure number={1} caption="c" width="wide" minHeight={420}>
        <p>body</p>
      </Figure>,
    );
    const figure = screen.getByRole('figure');
    expect(figure.getAttribute('data-width')).toBe('wide');
    expect((figure.querySelector('.blog-figure-body') as HTMLElement).style.getPropertyValue('--figure-min-height')).toBe('420px');
  });
});
