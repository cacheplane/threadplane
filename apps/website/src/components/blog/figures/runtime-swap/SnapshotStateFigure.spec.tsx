// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SnapshotStateFigure } from './SnapshotStateFigure';

describe('SnapshotStateFigure', () => {
  it('shows the availability lost to a partial snapshot and kept by a whole one', () => {
    render(<SnapshotStateFigure />);
    const partial = screen.getByRole('group', { name: 'The hook returns only the booking' });
    const whole = screen.getByRole('group', { name: 'The hook returns the whole schedule' });
    expect(within(partial).getByText(/"booking"/).textContent).not.toContain('availability');
    expect(within(whole).getByText(/"booking"/).textContent).toContain('"availability"');
    expect(within(partial).getByText('The availability is gone.')).toBeTruthy();
  });
});
