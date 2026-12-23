// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FixtureOrderFigure } from './FixtureOrderFigure';

const rounds = (container: HTMLElement) =>
  [...container.querySelectorAll('.blog-fixture-rounds li')].map((li) => li.getAttribute('data-matched'));

describe('FixtureOrderFigure', () => {
  it("opens on the file's order, which finishes", () => {
    const { container } = render(<FixtureOrderFigure />);
    expect(screen.getByRole('radio', { name: 'As the file orders them' }).getAttribute('aria-checked')).toBe('true');
    expect(rounds(container)).toEqual(['first', 'continuation']);
    expect(screen.getByText('The run finishes after two model calls.')).toBeTruthy();
    const entries = container.querySelectorAll('.blog-fixture-entries code');
    expect(entries[0].textContent).toContain('"hasToolResult": true');
  });

  it('swaps the entries and loops', () => {
    const { container } = render(<FixtureOrderFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Swapped' }));
    expect(container.querySelectorAll('.blog-fixture-entries code')[0].textContent).not.toContain('hasToolResult');
    expect(rounds(container)).toEqual(['first', 'first', 'first']);
    expect(screen.getByText('The run never finishes, and nothing errors.')).toBeTruthy();
  });

  it('moves between orders with the arrow keys', () => {
    render(<FixtureOrderFigure />);
    const first = screen.getByRole('radio', { name: 'As the file orders them' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Swapped' }).getAttribute('aria-checked')).toBe('true');
  });
});
