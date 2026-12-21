// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrialGrid, type TrialOutcome } from './TrialGrid';

const cells = (early: number, asked: number): TrialOutcome[] => [
  ...Array.from({ length: 10 }, (_, i): TrialOutcome => (i < early ? 'early' : 'pass')),
  ...Array.from({ length: 10 }, (_, i): TrialOutcome => (i < asked ? 'asked' : 'pass')),
];
const legend = { pass: 'Passed', early: 'Searched too early', asked: 'Asked unnecessarily' };

describe('TrialGrid', () => {
  it('draws one cell per trial and says what the row adds up to', () => {
    render(
      <TrialGrid
        rows={[
          { label: 'Original prompt', cells: cells(2, 0) },
          { label: 'Revised prompt', cells: cells(0, 2) },
        ]}
        groups={[
          { label: 'Ambiguous trips', size: 10 },
          { label: 'Clear trips', size: 10 },
        ]}
        legend={legend}
        note="Illustrative results"
      />,
    );
    const original = screen.getByRole('group', { name: 'Original prompt' });
    expect(original.querySelectorAll('.blog-trial-cell')).toHaveLength(20);
    expect(original.querySelectorAll('.blog-trial-cell[data-outcome="early"]')).toHaveLength(2);
    expect(original.textContent).toContain('18 of 20 passed; 2 searched too early');
    expect(screen.getByRole('group', { name: 'Revised prompt' }).textContent).toContain('18 of 20 passed; 2 asked unnecessarily');
    expect(screen.getAllByText('Ambiguous trips').length).toBeGreaterThan(0);
    expect(screen.getByText('Illustrative results')).toBeTruthy();
  });
});
