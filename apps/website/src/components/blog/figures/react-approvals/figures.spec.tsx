// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RefundPathsFigure } from './RefundPathsFigure';
import { StaleCardFigure } from './StaleCardFigure';
import { UncertainOutcomeFigure } from './UncertainOutcomeFigure';
import { refundScenario as s } from './scenario';

describe('StaleCardFigure', () => {
  const card = (name: string) => within(screen.getByRole('region', { name }));

  it('shows the same refund on both cards', () => {
    render(<StaleCardFigure />);
    for (const name of [s.stale.old.label, s.stale.current.label]) {
      expect(card(name).getByText(s.card.customer)).toBeTruthy();
      expect(card(name).getByText(s.card.amount)).toBeTruthy();
      expect(card(name).getByRole('button', { name: 'Issue refund' })).toBeTruthy();
    }
  });

  it('refuses the old card and sends the current one', () => {
    render(<StaleCardFigure />);
    fireEvent.click(card(s.stale.old.label).getByRole('button', { name: 'Issue refund' }));
    const refused = card(s.stale.old.label).getByText(s.stale.refused);
    expect(document.activeElement).toBe(refused);
    fireEvent.click(card(s.stale.current.label).getByRole('button', { name: 'Issue refund' }));
    expect(document.activeElement).toBe(card(s.stale.current.label).getByText(s.stale.sent));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getAllByRole('button', { name: 'Issue refund' })).toHaveLength(2);
  });
});

describe('RefundPathsFigure', () => {
  it('shows each answer’s payload and receipt, then starts over', () => {
    const { container } = render(<RefundPathsFigure />);
    const field = () => container.querySelector('.blog-refund-edit-value')?.textContent;
    for (const path of s.paths) {
      expect(field()).toBe(s.card.drafted);
      fireEvent.click(screen.getByRole('button', { name: path.label }));
      expect(field()).toBe(path.id === 'edit' ? s.card.edited : s.card.drafted);
      const result = container.querySelector<HTMLElement>('.blog-refund-result')!;
      expect(document.activeElement).toBe(result);
      expect(result.querySelector('code')?.textContent).toBe(path.payload);
      expect(result.textContent).toContain(path.receipt.replaceAll('`', ''));
      expect(container.querySelector('.blog-refund-record')?.textContent).toBe(path.record);
      fireEvent.click(screen.getByRole('button', { name: 'Try another answer' }));
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Issue refund' }));
    }
  });
});

describe('UncertainOutcomeFigure', () => {
  it('opens on the dropped connection and switches to the finished run', () => {
    const { container } = render(<UncertainOutcomeFigure />);
    expect(container.querySelector('.blog-ending-alert')?.textContent).toBe(s.endings[1].alert);
    expect(container.querySelector('.blog-ending-row')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: s.endings[0].label }));
    expect(container.querySelector('.blog-ending-alert')).toBeNull();
    expect(container.querySelector('.blog-ending-row')?.textContent).toContain('re_demo_C42');
    expect(container.textContent).toContain(s.endings[0].status);
  });
});
