// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReadingListToolsFigure } from './ReadingListToolsFigure';

const result = () =>
  document.querySelector('.blog-code-result-output')?.textContent ?? '';
const bands = () =>
  [...document.querySelectorAll<HTMLElement>('.blog-code-hl')].map((el) =>
    el.style.getPropertyValue('--hl-line')
  );

describe('ReadingListToolsFigure', () => {
  it('starts on add_link: an action whose handler returns the result', () => {
    render(
      <ReadingListToolsFigure>
        <pre>registry</pre>
      </ReadingListToolsFigure>
    );
    expect(result()).toContain('action()');
    expect(result()).toContain('{ "saved": 1 }');
    expect(bands()).toEqual(['6', '7', '8', '9', '10']);
  });

  it('switches to the view and the ask', () => {
    render(
      <ReadingListToolsFigure>
        <pre>registry</pre>
      </ReadingListToolsFigure>
    );
    fireEvent.click(screen.getByRole('radio', { name: 'link_card' }));
    expect(result()).toContain('view()');
    expect(result()).toContain('{ "shown": true }');
    expect(result()).toContain('without waiting for the card');
    expect(result()).not.toMatch(/when the card renders/);
    fireEvent.click(screen.getByRole('radio', { name: 'confirm_clear' }));
    expect(result()).toContain('ask()');
    expect(result()).toContain('The person’s answer');
    expect(bands()).toEqual(['16', '17', '18', '19', '20']);
  });

  it('keeps the post’s code as its child', () => {
    render(
      <ReadingListToolsFigure>
        <pre>registry</pre>
      </ReadingListToolsFigure>
    );
    expect(screen.getByText('registry')).toBeTruthy();
  });
});
