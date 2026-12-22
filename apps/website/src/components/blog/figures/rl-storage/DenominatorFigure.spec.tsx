// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DenominatorFigure } from './DenominatorFigure';

const summary = (name: string) => within(screen.getByRole('region', { name })).getByText(/complaint/).textContent;

describe('DenominatorFigure', () => {
  it('draws 100 requests per router', () => {
    const { container } = render(<DenominatorFigure />);
    const grids = container.querySelectorAll('.blog-denominator-grid');
    expect(grids).toHaveLength(2);
    const count = (grid: Element, cell: string) => grid.querySelectorAll(`[data-cell="${cell}"]`).length;
    expect([count(grids[0], 'clean'), count(grids[0], 'complaint'), count(grids[0], 'none')]).toEqual([81, 9, 10]);
    expect([count(grids[1], 'clean'), count(grids[1], 'complaint'), count(grids[1], 'none')]).toEqual([60, 0, 40]);
  });

  it('starts out of confirmed bookings, where always asking looks perfect', () => {
    render(<DenominatorFigure />);
    expect(summary('Original')).toBe('90% of confirmed bookings had no complaint');
    expect(summary('Always ask')).toBe('100% of confirmed bookings had no complaint');
  });

  it('switches to every request', () => {
    render(<DenominatorFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Out of every request' }));
    expect(summary('Original')).toBe('81 of 100 requests ended in a booking without a complaint');
    expect(summary('Always ask')).toBe('60 of 100 requests ended in a booking without a complaint');
  });

  it('labels the numbers as hypothetical', () => {
    render(<DenominatorFigure />);
    expect(screen.getByText('Hypothetical numbers: 100 requests per router')).toBeTruthy();
  });
});
