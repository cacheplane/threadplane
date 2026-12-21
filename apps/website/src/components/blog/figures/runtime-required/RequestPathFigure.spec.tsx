// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { RequestPathFigure } from './RequestPathFigure';

describe('RequestPathFigure', () => {
  it('draws three paths and tags where each one runs the loop', () => {
    render(<RequestPathFigure />);
    const paths = screen.getAllByRole('region');
    expect(paths).toHaveLength(3);
    for (const path of paths) expect(within(path).getAllByRole('listitem')).toHaveLength(3);
    const first = screen.getByRole('region', { name: 'A library server in the path' });
    expect(within(first).getByText('Agent loop, or forwards it')).toBeTruthy();
    expect(within(first).getByText('Agent loop, if forwarded')).toBeTruthy();
    const ours = screen.getByRole('region', { name: 'Threadplane: the loop stays in your agent' });
    expect(ours.querySelector('[data-loop]')?.textContent).toContain('Your agent server');
  });
});
