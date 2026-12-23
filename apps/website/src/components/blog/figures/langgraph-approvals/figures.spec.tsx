// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RefundPlacementFigure } from './RefundPlacementFigure';
import { ReturnFigure } from './ReturnFigure';
import { approvalsScenario as s } from './scenario';

describe('RefundPlacementFigure', () => {
  it('opens on the refund before the pause and counts each placement', () => {
    const { container } = render(<RefundPlacementFigure />);
    const counts = () => [...container.querySelectorAll('dd')].map((dd) => dd.textContent);
    expect(counts()).toEqual(['2 refunds', '2 refunds', '3 refunds']);
    for (const placement of s.placements) {
      fireEvent.click(screen.getByRole('radio', { name: placement.label }));
      expect(counts()).toEqual(placement.refunds.map((count) => s.counts[count]));
      expect(container.querySelector('[data-refund]')?.textContent).toContain('refund(state)');
    }
    expect(container.querySelectorAll('dd[data-tone="warn"]')).toHaveLength(0);
  });
});

describe('ReturnFigure', () => {
  it('opens on the late decline and shows the card only while a question waits', () => {
    render(<ReturnFigure />);
    const page = within(screen.getByRole('region', { name: 'On the page' }));
    expect(page.getByText(/Refund of \$47\.50 issued/)).toBeTruthy();
    for (const item of s.returns) {
      fireEvent.click(screen.getByRole('radio', { name: item.label }));
      expect(!!page.queryByText(s.card.title)).toBe(item.card);
      expect(!!page.queryByText(s.empty)).toBe(item.rows.length === 0);
    }
  });
});
