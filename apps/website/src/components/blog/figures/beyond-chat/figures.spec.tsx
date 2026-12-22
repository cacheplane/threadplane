// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ActionSurfaceFigure } from './ActionSurfaceFigure';
import { DashboardUpdateFigure } from './DashboardUpdateFigure';
import { dashboardScenario as s } from './scenario';

describe('DashboardUpdateFigure', () => {
  const rows = (container: HTMLElement) => [...container.querySelectorAll('tbody tr td:first-child')].map((td) => td.textContent);
  const badges = (container: HTMLElement) =>
    [...container.querySelectorAll('.blog-dash-badge')].map((badge) => badge.textContent);

  it('opens on the built dashboard with five disruptions', () => {
    const { container } = render(<DashboardUpdateFigure />);
    expect(screen.getByText(s.requests[0].message)).toBeTruthy();
    expect(rows(container)).toEqual(['UA123', 'AA456', 'DL789', 'B6101', 'UA204']);
    expect(container.querySelectorAll('.blog-dash-stat')).toHaveLength(4);
    expect(badges(container)).toEqual(['Changed', 'Changed', 'Same']);
  });

  it('a filter changes state under the same layout', () => {
    const { container } = render(<DashboardUpdateFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Filter to cancelled flights' }));
    expect(rows(container)).toEqual(['AA456', 'UA204', 'UA640']);
    expect(container.querySelectorAll('.blog-dash-stat')).toHaveLength(4);
    expect(badges(container)).toEqual(['Same', 'Changed', 'Same']);
  });

  it('a new arrangement is a new layout', () => {
    const { container } = render(<DashboardUpdateFigure />);
    fireEvent.click(screen.getByRole('radio', { name: s.requests[2].label }));
    const view = within(screen.getByRole('group', { name: 'The dashboard' }));
    expect(view.getByText('Flights Today')).toBeTruthy();
    expect(view.getByText('312')).toBeTruthy();
    expect(container.querySelectorAll('.blog-dash-stat')).toHaveLength(1);
    expect(badges(container)).toEqual(['Changed', 'Same', 'Same']);
  });
});

describe('ActionSurfaceFigure', () => {
  it('marks only the retain holds, as the demo table does, and names the rest in the decision', () => {
    const { container } = render(<ActionSurfaceFigure />);
    const marked = [...container.querySelectorAll('li[data-retain] code')].map((code) => code.textContent);
    expect(marked).toEqual(s.surfaces.rows.filter((row) => row.retain).map((row) => row.id));
    expect([...container.querySelectorAll('.blog-surface-rows li span')].map((el) => el.className)).not.toContain(
      'blog-surface-mark',
    );
    expect(container.querySelector('.blog-surface-reason')?.textContent).toContain(s.surfaces.pending.join(', '));
  });

  it('Accept and Ignore report what the tool did, then start over', () => {
    const { container } = render(<ActionSurfaceFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    const result = container.querySelector<HTMLElement>('.blog-surface-result')!;
    expect(document.activeElement).toBe(result);
    expect(result.textContent).toContain(s.surfaces.accept.result);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Accept' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ignore' }));
    expect(container.querySelector('.blog-surface-result')?.textContent).toContain(s.surfaces.ignore.summary);
  });
});
