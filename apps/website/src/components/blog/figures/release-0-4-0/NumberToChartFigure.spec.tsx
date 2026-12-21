// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useRadioGroup } from '../use-radio-group';
import { NumberToChartFigure } from './NumberToChartFigure';

const radio = (name: string) => screen.getByRole('radio', { name });
const sent = () => document.querySelector('.blog-chart-sent code')?.textContent ?? '';
const drawn = () => document.querySelector('.blog-chart-drawn') as HTMLElement;

describe('NumberToChartFigure', () => {
  it('starts on the trend', () => {
    render(<NumberToChartFigure />);
    expect(radio('Ask for the trend').getAttribute('aria-checked')).toBe('true');
    expect(sent()).toContain('"line_chart"');
    expect(sent()).toContain('"/on_time_trend"');
    expect(screen.getByRole('img', { name: /May 2025 to April 2026.*84\.2%/ })).toBeTruthy();
    const rows = within(drawn()).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(12);
    expect(rows[0].textContent).toBe('May 202582.4%');
    expect(rows[11].textContent).toBe('April 202684.2%');
  });

  it('asking for the rate shows the stat card', () => {
    render(<NumberToChartFigure />);
    fireEvent.click(radio('Ask for the rate'));
    expect(sent()).toContain('"stat_card"');
    expect(sent()).toContain('"/on_time/value"');
    expect(within(drawn()).getByText('84.2%')).toBeTruthy();
    expect(within(drawn()).getByText('+1.4%')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('arrow keys move the choice with one tab stop', () => {
    render(<NumberToChartFigure />);
    const trend = radio('Ask for the trend');
    trend.focus();
    fireEvent.keyDown(trend, { key: 'ArrowLeft' });
    const rate = radio('Ask for the rate');
    expect(rate.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(rate);
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toHaveLength(1);
  });

  it('states its point in the caption', () => {
    render(<NumberToChartFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. The agent picks the layout and what it binds to. Your registered component does the drawing.',
    );
  });
});

function Harness() {
  const { radioProps } = useRadioGroup(2, undefined, 1);
  return (
    <div role="radiogroup">
      <button type="button" {...radioProps(0)}>
        First
      </button>
      <button type="button" {...radioProps(1)}>
        Second
      </button>
    </div>
  );
}

describe('useRadioGroup', () => {
  it('starts on the initial index', () => {
    render(<Harness />);
    expect(radio('Second').getAttribute('aria-checked')).toBe('true');
    expect(radio('First').tabIndex).toBe(-1);
  });
});
