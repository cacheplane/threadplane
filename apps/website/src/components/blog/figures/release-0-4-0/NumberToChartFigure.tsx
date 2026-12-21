'use client';
import type { CSSProperties } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { releaseScenario } from './scenario';

const { label, latest, trend, rateElement, trendElement } =
  releaseScenario.dashboard;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** `2025-05` as `May 2025`. */
function monthName(month: string): string {
  const [year, index] = month.split('-');
  return `${MONTHS[Number(index) - 1]} ${year}`;
}

const CHOICES = [
  {
    label: 'Ask for the rate',
    element: rateElement,
    announcement: 'Your component draws a stat card for April.',
  },
  {
    label: 'Ask for the trend',
    element: trendElement,
    announcement: 'Your component draws a line chart of the past year.',
  },
] as const;

// Chart geometry, in viewBox units. The y axis spans 78% to 86%. Only lines
// are drawn in the SVG; its labels and end dot are page text laid over it at
// the same points, so they keep their size however narrow the drawing gets.
const WIDTH = 600;
const HEIGHT = 200;
const LEFT = 8;
const RIGHT = 592;
const TOP = 12;
const BOTTOM = 188;
const LOW = 78;
const HIGH = 86;
const GRID = [86, 82, 78];

const x = (index: number) =>
  LEFT + (index * (RIGHT - LEFT)) / (trend.length - 1);
const y = (pct: number) =>
  BOTTOM - ((pct - LOW) * (BOTTOM - TOP)) / (HIGH - LOW);
const points = trend
  .map((point, index) => `${x(index)},${y(point.onTimePct)}`)
  .join(' ');
/** A viewBox point as a position over the drawing, in percent. */
const at = (px: number, py: number) =>
  ({
    '--x': `${(px / WIDTH) * 100}%`,
    '--y': `${(py / HEIGHT) * 100}%`,
  } as CSSProperties);
const first = trend[0];
const last = trend[trend.length - 1];
const chartName = `${label} by month, ${monthName(first.month)} to ${monthName(
  last.month
)}. ${monthName(last.month).split(' ')[0]}: ${latest.value}.`;

function TrendChart() {
  const end = at(x(trend.length - 1), y(last.onTimePct));
  return (
    <>
      <div className="blog-chart-plot">
        <div className="blog-chart-labels blog-chart-yaxis" aria-hidden="true">
          {GRID.map((pct) => (
            <span key={pct} className="blog-chart-label" style={at(0, y(pct))}>
              {`${pct}%`}
            </span>
          ))}
        </div>
        <div className="blog-chart-area">
          <svg
            className="blog-chart-svg"
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label={chartName}
          >
            {GRID.map((pct) => (
              <line
                key={pct}
                x1={LEFT}
                x2={RIGHT}
                y1={y(pct)}
                y2={y(pct)}
                className="blog-chart-grid"
              />
            ))}
            <polyline points={points} className="blog-chart-line" />
          </svg>
          <div className="blog-chart-labels" aria-hidden="true">
            <span className="blog-chart-dot" style={end} />
            <span className="blog-chart-label blog-chart-value" style={end}>
              {latest.value}
            </span>
          </div>
        </div>
        <div className="blog-chart-labels blog-chart-xaxis" aria-hidden="true">
          <span className="blog-chart-label">{monthName(first.month)}</span>
          <span className="blog-chart-label">{monthName(last.month)}</span>
        </div>
      </div>
      {/* A clipping box rather than `sr-only` on the table: the article's
          unlayered table styles would otherwise widen it past the page. */}
      <div className="blog-visually-hidden">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">On time</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((point) => (
              <tr key={point.month}>
                <th scope="row">{monthName(point.month)}</th>
                <td>{`${point.onTimePct.toFixed(1)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function StatCard() {
  return (
    <div className="blog-chart-stat">
      <p className="blog-chart-stat-label">{label}</p>
      <p className="blog-chart-stat-value">{latest.value}</p>
      <p className="blog-chart-stat-delta">{latest.delta}</p>
    </div>
  );
}

/**
 * Figure 2 of the 0.4.0 release post: the element the agent sends beside what
 * the app's registered component draws from it, for a number and for a chart.
 */
export function NumberToChartFigure() {
  const { selected, radioProps } = useRadioGroup(CHOICES.length, undefined, 1);
  const choice = CHOICES[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The agent picks the layout and what it binds to. Your registered component does the drawing."
    >
      <div className="blog-chart">
        <div
          className="blog-chart-choices"
          role="radiogroup"
          aria-label="What to ask the agent"
        >
          {CHOICES.map((item, index) => (
            <button
              key={item.label}
              type="button"
              data-mdx-chrome
              {...radioProps(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-chart-panes">
          <section
            className="blog-chart-pane blog-chart-sent"
            aria-label="The agent sends"
          >
            <p className="blog-chart-pane-label">The agent sends</p>
            <pre>
              <code>{JSON.stringify(choice.element, null, 2)}</code>
            </pre>
          </section>
          <section
            className="blog-chart-pane blog-chart-drawn"
            aria-label="Your component draws"
          >
            <p className="blog-chart-pane-label">Your component draws</p>
            {choice.element.type === 'line_chart' ? (
              <TrendChart />
            ) : (
              <StatCard />
            )}
          </section>
        </div>
        <p className="blog-visually-hidden" role="status">
          {choice.announcement}
        </p>
      </div>
    </Figure>
  );
}
