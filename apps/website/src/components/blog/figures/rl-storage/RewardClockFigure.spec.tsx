// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RewardClockFigure } from './RewardClockFigure';

const reward = () => screen.getByRole('status').querySelector('b')?.textContent;
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const complaintRow = () => screen.getByRole('row', { name: /I reported the wrong destination/ }).textContent;

describe('RewardClockFigure', () => {
  it('starts on the day-eight export, before the complaint arrived', () => {
    render(<RewardClockFigure />);
    expect(screen.getByRole('radio', { name: 'trips-v1 on day 8' }).getAttribute('aria-checked')).toBe('true');
    expect(reward()).toBe('+1');
    expect(complaintRow()).toContain('Not in the database yet');
  });

  it('gives +1, −1, +1 across the three exports with both dates', () => {
    render(<RewardClockFigure />);
    const seen = ['trips-v1 on day 8', 'trips-v2 on day 10', 'trips-v1, rebuilt on day 10'].map((name) => {
      pick(name);
      return reward();
    });
    expect(seen).toEqual(['+1', '−1', '+1']);
    expect(complaintRow()).toContain('Arrived after the cutoff');
  });

  it('lets the complaint leak into the rebuild when only the filing date is read', () => {
    render(<RewardClockFigure />);
    pick('trips-v1, rebuilt on day 10');
    pick('Filing date only');
    expect(reward()).toBe('−1');
    expect(complaintRow()).toContain('Counts against the booking');
  });

  it('never counts the complaint when only the receipt date is read', () => {
    render(<RewardClockFigure />);
    pick('trips-v2 on day 10');
    pick('Receipt date only');
    expect(reward()).toBe('+1');
    expect(complaintRow()).toContain('Counted outside the seven days');
  });

  it('moves between exports with the arrow keys', () => {
    render(<RewardClockFigure />);
    const first = screen.getByRole('radio', { name: 'trips-v1 on day 8' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'trips-v2 on day 10' }));
    expect(reward()).toBe('−1');
  });

  it('announces the reward in one status region', () => {
    render(<RewardClockFigure />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(0);
  });
});
