// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MidStreamFigure } from './MidStreamFigure';

const verdict = (container: HTMLElement) => container.querySelector('.blog-midstream-verdict')?.textContent;
const frames = (container: HTMLElement, attribute: string) =>
  [...container.querySelectorAll('.blog-midstream-frames li')].filter((li) => li.hasAttribute(attribute)).length;

describe('MidStreamFigure', () => {
  it('opens on the merging consumer checked at the end, which passes', () => {
    const { container } = render(<MidStreamFigure />);
    expect(frames(container, 'data-brief')).toBe(2);
    expect(frames(container, 'data-checked')).toBe(1);
    expect(verdict(container)).toBe('Passes');
  });

  it('fails the merging consumer once every frame is checked', () => {
    const { container } = render(<MidStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Assert on every frame' }));
    expect(frames(container, 'data-checked')).toBe(8);
    expect(verdict(container)).toBe('Fails at frame 3');
  });

  it("passes the session's transcript either way", () => {
    const { container } = render(<MidStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Threadplane’s session' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Assert on every frame' }));
    expect(frames(container, 'data-brief')).toBe(0);
    expect(verdict(container)).toBe('Passes');
  });
});
