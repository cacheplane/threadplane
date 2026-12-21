// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ApprovalRaceFigure } from './ApprovalRaceFigure';

const region = (name: 'React · thread 1' | 'Angular · thread 2') => screen.getByRole('region', { name });
const panel = (name: 'React · thread 1' | 'Angular · thread 2') => within(region(name));
const react = () => panel('React · thread 1');
const angular = () => panel('Angular · thread 2');
const press = (p: ReturnType<typeof panel>, name: 'Approve' | 'Decline') =>
  fireEvent.click(p.getByRole('button', { name }));
const receiptOf = (name: 'React · thread 1' | 'Angular · thread 2') =>
  (region(name).querySelector('.blog-race-receipt')?.textContent ?? '').trim();
const log = () => within(screen.getByRole('list', { name: 'Server' })).queryAllByRole('listitem').map((li) => li.textContent);

describe('ApprovalRaceFigure', () => {
  it('both panels propose the same slot', () => {
    render(<ApprovalRaceFigure />);
    for (const p of [react(), angular()]) {
      expect(p.getByText('Design review')).toBeTruthy();
      expect(p.getByText('Tuesday 10:00 · 30 min')).toBeTruthy();
      expect(p.getByRole('button', { name: 'Approve' })).toBeTruthy();
      expect(p.getByRole('button', { name: 'Decline' })).toBeTruthy();
    }
    expect(log()).toEqual([]);
  });

  it('the first approval books the slot', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    expect(receiptOf('React · thread 1')).toBe('Booked');
    expect(angular().getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(log()).toHaveLength(1);
    expect(log()[0]).toMatch(/thread 1.*booked/);
  });

  it('the second approval finds the slot taken', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    press(angular(), 'Approve');
    expect(receiptOf('Angular · thread 2')).toBe('Slot unavailable');
    expect(log()).toHaveLength(2);
    expect(log()[1]).toMatch(/thread 2.*unavailable/);
  });

  it('order does not matter', () => {
    render(<ApprovalRaceFigure />);
    press(angular(), 'Approve');
    press(react(), 'Approve');
    expect(receiptOf('Angular · thread 2')).toBe('Booked');
    expect(receiptOf('React · thread 1')).toBe('Slot unavailable');
  });

  it('declining leaves the slot free', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Decline');
    press(angular(), 'Approve');
    expect(receiptOf('React · thread 1')).toBe('Declined');
    expect(receiptOf('Angular · thread 2')).toBe('Booked');
  });

  it('declining after the other booked reads Declined', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    press(angular(), 'Decline');
    expect(receiptOf('Angular · thread 2')).toBe('Declined');
  });

  it('a panel answers once', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    expect(react().queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(react().queryByRole('button', { name: 'Decline' })).toBeNull();
    expect(log()).toHaveLength(1);
  });

  it('moves focus to the receipt', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    expect(document.activeElement).toBe(react().getByText('Booked'));
  });

  it('announces each receipt once, through the focus move', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    press(angular(), 'Approve');
    expect(document.activeElement).toBe(angular().getByText('Slot unavailable'));
    expect(document.querySelector('[aria-live], [role="status"]')).toBeNull();
  });

  it('reset restores both proposals', () => {
    render(<ApprovalRaceFigure />);
    press(react(), 'Approve');
    press(angular(), 'Approve');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(react().getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(angular().getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(receiptOf('React · thread 1')).toBe('');
    expect(receiptOf('Angular · thread 2')).toBe('');
    expect(log()).toEqual([]);
  });

  it('states its point in the caption', () => {
    render(<ApprovalRaceFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 3. Both people approved. The receipt, not the button, tells each screen what happened.',
    );
  });
});
