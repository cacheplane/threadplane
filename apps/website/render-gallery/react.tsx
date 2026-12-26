import type {
  ReactRenderRegistry,
  RenderViewProps,
} from '@threadplane/react/render';
import { heights, type Name, type Point } from './examples';

function write(
  { bindings, set }: RenderViewProps,
  value: string | number | boolean
) {
  if (bindings?.value) set?.(bindings.value, value);
}

function Checkbox(view: RenderViewProps) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={Boolean(view.props.value)}
        onChange={(e) => write(view, e.currentTarget.checked)}
      />
      <span>{String(view.props.label)}</span>
    </label>
  );
}

export const registry = {
  Card({ props, children }) {
    return (
      <div className="trip-card stack">
        <div>
          <h3>{String(props.title)}</h3>
          <p>{String(props.subtitle)}</p>
        </div>
        {children}
      </div>
    );
  },
  BarChart(view) {
    const points = view.props.points as readonly Point[];
    const sizes = heights(points);
    const selected = Number(view.props.value);
    const { label, amount } = points[selected];
    return (
      <div className="chart" role="group" aria-label={String(view.props.label)}>
        <div className="line">
          <strong>{String(view.props.label)}</strong>
          <span>{`${label} · €${amount}`}</span>
        </div>
        <div className="bars">
          {points.map((point, index) => (
            <button
              type="button"
              key={point.label}
              aria-pressed={selected === index}
              aria-label={point.label + ' €' + point.amount}
              onClick={() => write(view, index)}
            >
              <span style={{ height: sizes[index] + '%' }} />
              {point.label}
            </button>
          ))}
        </div>
      </div>
    );
  },
  Task(view) {
    return (
      <div className="task">
        <Checkbox {...view} />
      </div>
    );
  },
  Button({ props, emit }) {
    return (
      <button
        className="save"
        type="button"
        disabled={Boolean(props.disabled)}
        onClick={() => emit?.('press')}
      >
        {String(props.label)}
      </button>
    );
  },
  TextField(view) {
    return (
      <label className="field">
        {String(view.props.label)}
        <input
          type="text"
          value={String(view.props.value)}
          onChange={(e) => write(view, e.currentTarget.value)}
        />
      </label>
    );
  },
  Select(view) {
    return (
      <label className="field">
        {String(view.props.label)}
        <select
          value={String(view.props.value)}
          onChange={(e) => write(view, e.currentTarget.value)}
        >
          {(view.props.options as readonly string[]).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
    );
  },
  Checkbox,
  Stepper(view) {
    const label = String(view.props.label);
    const value = Number(view.props.value);
    return (
      <div className="line" role="group" aria-label={label}>
        <span>{label}</span>
        <div className="stepper">
          <button
            type="button"
            aria-label={'Decrease ' + label}
            disabled={value <= Number(view.props.min)}
            onClick={() => write(view, value - 1)}
          >
            −
          </button>
          <output>{value}</output>
          <button
            type="button"
            aria-label={'Increase ' + label}
            disabled={value >= Number(view.props.max)}
            onClick={() => write(view, value + 1)}
          >
            +
          </button>
        </div>
      </div>
    );
  },
  Slider(view) {
    const { props } = view;
    return (
      <label className="field">
        <span className="line">
          {String(props.label)}
          <span>{`€${Number(props.value)}`}</span>
        </span>
        <input
          type="range"
          min={Number(props.min)}
          max={Number(props.max)}
          value={Number(props.value)}
          onChange={(e) => write(view, e.currentTarget.valueAsNumber)}
        />
      </label>
    );
  },
  StatCard({ props }) {
    return (
      <div className="line">
        {String(props.label)}
        <strong className="stat" aria-live="polite">
          {String(props.value)}
        </strong>
      </div>
    );
  },
  Badge: ({ props }) => <span className="badge">{String(props.text)}</span>,
  Progress({ props }) {
    return (
      <label className="field">
        <span className="line">
          {String(props.label)}
          <span>{`${Number(props.value)}%`}</span>
        </span>
        <progress value={Number(props.value)} max="100" />
      </label>
    );
  },
  Heading: ({ props }) => <h3>{String(props.text)}</h3>,
  Text: ({ props }) => <p>{String(props.text)}</p>,
  Stack: ({ children }) => <div className="stack">{children}</div>,
  Divider: () => <hr />,
} satisfies Record<
  Exclude<Name, 'PendingFallback'>,
  ReactRenderRegistry[string]
>;
