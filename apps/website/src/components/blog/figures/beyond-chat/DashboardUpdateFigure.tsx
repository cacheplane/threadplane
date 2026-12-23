'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { dashboardScenario as s } from './scenario';

const LOW = 78;
const HIGH = 85;
/** The trend as a polyline in a 120 x 40 box. */
const TREND = s.trend
  .map((pct, index) => [(index / (s.trend.length - 1)) * 120, 40 - ((pct - LOW) / (HIGH - LOW)) * 36 - 2])
  .map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1))
  .join(' ');
const TALLEST = Math.max(...s.byAirline);

function Stat({ stat }: { stat: (typeof s.stats)[number] }) {
  return (
    <div className="blog-dash-card blog-dash-stat">
      <p className="blog-dash-label">{stat.label}</p>
      <p className="blog-dash-value">{stat.value}</p>
      <p className="blog-dash-delta">{stat.delta}</p>
    </div>
  );
}

function Dashboard({ rows, filtered }: { rows: (typeof s.requests)[number]['rows']; filtered: boolean }) {
  return (
    <div className="blog-dash">
      <div className="blog-dash-stats">
        {s.stats.map((stat) => (
          <Stat key={stat.label} stat={stat} />
        ))}
      </div>
      <div className="blog-dash-charts">
        <div className="blog-dash-card">
          <p className="blog-dash-label">{s.trendTitle}</p>
          <svg className="blog-dash-spark" viewBox="0 0 120 40" aria-hidden="true" preserveAspectRatio="none">
            <polyline points={TREND} />
          </svg>
          <p className="blog-dash-note">{s.trendSummary}</p>
        </div>
        <div className="blog-dash-card">
          <p className="blog-dash-label">{s.airlineTitle}</p>
          <svg className="blog-dash-bars" viewBox="0 0 120 40" aria-hidden="true" preserveAspectRatio="none">
            {s.byAirline.map((count, index) => (
              <rect key={index} x={index * 30 + 4} width={22} y={40 - (count / TALLEST) * 38} height={(count / TALLEST) * 38} />
            ))}
          </svg>
          <p className="blog-dash-note">{s.airlineSummary}</p>
        </div>
      </div>
      <div className="blog-dash-card" data-changed={filtered ? '' : undefined}>
        <p className="blog-dash-label">{s.tableTitle}</p>
        <div className="blog-dash-table" tabIndex={0} role="region" aria-label={s.tableTitle}>
          <table>
            <thead>
              <tr>
                {s.columnLabels.map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.flight}>
                  <td>{row.flight}</td>
                  <td>{row.type}</td>
                  <td>{row.minutes}</td>
                  <td>{row.route}</td>
                  <td>{row.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/**
 * Figure 1 of the beyond-chat post: the json-render dashboard example under
 * three requests. A filter changes state under the same layout; a new
 * arrangement is a new layout; the registry never moves.
 */
export function DashboardUpdateFigure() {
  const { selected, radioProps } = useRadioGroup(s.requests.length);
  const request = s.requests[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Filtering changes the data under the same layout. Asking for a different arrangement sends a new layout. Either way the app decides which components exist."
    >
      <div className="blog-dash-figure">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="Ask the agent">
          {s.requests.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-dash-ask">
          <p className="blog-dash-message">{request.message}</p>
          <p className="blog-dash-calls">
            <span>The prompt says to call</span> <code>{request.calls}</code>
            {request.then ? <span>{request.then}</span> : null}
          </p>
        </div>
        <div className="blog-dash-split">
          <div className="blog-dash-view" role="group" aria-label="The dashboard">
            {request.id === 'replace' ? (
              <div className="blog-dash">
                <Stat stat={s.stats[1]} />
                <p className="blog-dash-note">{s.replaceNote}</p>
              </div>
            ) : (
              <Dashboard rows={request.rows} filtered={request.id === 'filter'} />
            )}
          </div>
          <ul className="blog-dash-parts" aria-live="polite">
            {s.parts.map((part) => {
              const { changed, detail } = request.parts[part.id];
              return (
                <li key={part.id} data-changed={changed ? '' : undefined}>
                  <p className="blog-dash-part-head">
                    <b>{part.name}</b>
                    <span className="blog-dash-badge">{changed ? 'Changed' : 'Same'}</span>
                  </p>
                  <p className="blog-dash-part-says">{part.says}</p>
                  <p className="blog-dash-part-detail">{detail}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Figure>
  );
}
