// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PromptTrialsFigure } from './PromptTrialsFigure';

describe('PromptTrialsFigure', () => {
  it('shows 18 of 20 for both prompts, failing in opposite ways', () => {
    render(<PromptTrialsFigure />);
    expect(screen.getByRole('group', { name: 'Original prompt' }).textContent).toContain(
      '18 of 20 passed; 2 searched too early (ambiguous trips)',
    );
    expect(screen.getByRole('group', { name: 'Revised prompt' }).textContent).toContain(
      '18 of 20 passed; 2 asked unnecessarily (clear trips)',
    );
    expect(screen.getByText('Illustrative results')).toBeTruthy();
    expect(screen.getByRole('figure').getAttribute('data-width')).toBe('text');
  });
});
