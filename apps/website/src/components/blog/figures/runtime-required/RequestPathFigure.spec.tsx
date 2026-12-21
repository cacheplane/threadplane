// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { RequestPathFigure } from './RequestPathFigure';

describe('RequestPathFigure', () => {
  it('draws three paths, each with one box running the loop', () => {
    render(<RequestPathFigure />);
    const paths = screen.getAllByRole('region');
    expect(paths).toHaveLength(3);
    for (const path of paths) {
      expect(within(path).getAllByRole('listitem')).toHaveLength(3);
      expect(within(path).getAllByText('Agent loop')).toHaveLength(1);
    }
    const ours = screen.getByRole('region', { name: 'Threadplane: the loop stays in your agent' });
    expect(ours.querySelector('[data-loop]')?.textContent).toContain('Your agent server');
  });
});
