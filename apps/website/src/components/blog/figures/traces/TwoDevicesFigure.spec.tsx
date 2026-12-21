// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TwoDevicesFigure } from './TwoDevicesFigure';

const APPROVE = { name: 'Approve flight to Portland, Oregon (PDX)' };
const approve = () => screen.getByRole('button', APPROVE);
const approveGone = () => screen.queryByRole('button', APPROVE) === null;
const change = () => screen.getByRole('button', { name: 'Change destination to Maine' }) as HTMLButtonElement;
const server = () => document.querySelector('.blog-devices-server')?.textContent ?? '';

describe('TwoDevicesFigure', () => {
  it('accepts the old button before the phone changes the trip', () => {
    render(<TwoDevicesFigure />);
    expect(screen.getByText('Laptop · loaded at trip v2')).toBeTruthy();
    fireEvent.click(approve());
    expect(server()).toContain('offers v2 === trip v2 → F42 accepted');
    expect(change().disabled).toBe(true);
  });

  it('refuses the old button after the phone moves the trip to version 3', () => {
    render(<TwoDevicesFigure />);
    fireEvent.click(change());
    expect(screen.getByText('Trip v3 · Portland, Maine (PWM)')).toBeTruthy();
    fireEvent.click(approve());
    expect(server()).toContain('offers v2 !== trip v3 → null');
    expect(screen.getByText('Your trip changed. The laptop shows the new itinerary and asks again: F75 to Portland, Maine (PWM) at 7:30 pm.')).toBeTruthy();
    expect(approveGone()).toBe(true);
  });

  it('leaves one state when buttons are pressed quickly', () => {
    render(<TwoDevicesFigure />);
    const button = approve();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(document.querySelectorAll('.blog-devices-server li')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(change());
    fireEvent.click(approve());
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByText('Trip v2 · Portland, Oregon (PDX)')).toBeTruthy();
    expect(approveGone()).toBe(false);
    expect(server()).toBe('');
    expect(change().disabled).toBe(false);
  });

  it('moves focus to the laptop note when the button goes, and announces it only through that move', () => {
    render(<TwoDevicesFigure />);
    fireEvent.click(change());
    fireEvent.click(approve());
    const note = screen.getByText('Your trip changed. The laptop shows the new itinerary and asks again: F75 to Portland, Maine (PWM) at 7:30 pm.');
    expect(document.activeElement).toBe(note);
    expect(document.querySelector('[aria-live], [role="status"]')).toBeNull();
  });
});
