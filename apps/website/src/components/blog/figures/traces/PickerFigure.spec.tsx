// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PickerFigure } from './PickerFigure';

const wanted = () => within(screen.getByRole('group', { name: 'With the picker' }));

describe('PickerFigure', () => {
  it("shows Friday's button without an airport, and disabled", () => {
    render(<PickerFigure />);
    const friday = within(screen.getByRole('group', { name: 'Friday' }));
    expect((friday.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(true);
    expect(friday.getByText('The button never says which Portland.')).toBeTruthy();
  });

  it.each([
    ['Portland, Maine (PWM)', '1 search · to=PWM after=18:00', 'Approve flight to Portland, Maine (PWM)'],
    ['Portland, Oregon (PDX)', '1 search · to=PDX after=18:00', 'Approve flight to Portland, Oregon (PDX)'],
  ])('searches once after %s is chosen and names the airport on the button', (city, search, approve) => {
    render(<PickerFigure />);
    expect(wanted().getByText('Which Portland do you mean?')).toBeTruthy();
    expect(wanted().queryByText(/search ·/)).toBeNull();
    fireEvent.click(wanted().getByRole('button', { name: city }));
    expect(wanted().getByText(`${city}.`)).toBeTruthy();
    expect(wanted().getAllByText(/search ·/).map((line) => line.textContent)).toEqual([search]);
    expect(wanted().getByRole('button', { name: approve })).toBeTruthy();
    fireEvent.click(wanted().getByRole('button', { name: 'Ask again' }));
    expect(wanted().getByRole('button', { name: city })).toBeTruthy();
    expect(wanted().queryByText(/search ·/)).toBeNull();
  });
});
