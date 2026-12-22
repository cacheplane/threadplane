// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AttributionFigure } from './AttributionFigure';

const card = () => document.querySelector('.blog-attribution-card')?.textContent;
const related = () => Array.from(document.querySelectorAll('.blog-attribution-calls li[data-related] code')).map((c) => c.textContent);

describe('AttributionFigure', () => {
  it('starts with the announced binding', () => {
    render(<AttributionFigure />);
    expect(card()).toBe('itinerary · Itinerary LAX to JFK');
    expect(related()).toEqual(['call-2']);
  });

  it('relates the only open call', () => {
    render(<AttributionFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Only one call is open' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(card()).toBe('booking · Booking LAX to JFK');
  });

  it('leaves an ambiguous child unrelated, named by its node', () => {
    render(<AttributionFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Two calls, nothing to tell them apart' }));
    expect(card()).toBe('tools · no tool call');
    expect(related()).toEqual([]);
  });

  it('announces the result in one polite region', () => {
    const { container } = render(<AttributionFigure />);
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(1);
  });
});
