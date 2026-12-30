import { plot } from './flight-plot';

type ChartProps = { label: unknown; values: unknown };

function Chart({ label, values, line }: ChartProps & { line?: boolean }) {
  const chart = plot(values);
  if (!chart) return null;
  return (
    <div className="flight-chart">
      <span>{String(label)}</span>
      <div className="flight-count">
        <strong>{chart.total}</strong> this week
      </div>
      <div className="flight-plot">
        <svg viewBox="0 0 280 112" aria-hidden="true">
          {line ? (
            <>
              <polygon points={'20,108 ' + chart.line + ' 260,108'} />
              <polyline points={chart.line} />
              {chart.points.map((p) => (
                <circle key={p.day} cx={p.x} cy={p.y} r="5" />
              ))}
            </>
          ) : (
            chart.points.map((p) => (
              <rect
                key={p.day}
                x={p.x - 12}
                y={p.y}
                width="24"
                height={108 - p.y}
                rx="4"
              />
            ))
          )}
        </svg>
        <div className="flight-days">
          {chart.points.map((p) => (
            <span key={p.day}>
              {p.day} <b>{p.value}</b>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BarChart(props: ChartProps) {
  return <Chart {...props} />;
}

export function LineChart(props: ChartProps) {
  return <Chart {...props} line />;
}
