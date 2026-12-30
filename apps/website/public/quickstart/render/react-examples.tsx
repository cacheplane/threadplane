'use client';

import type {
  ReactRenderRegistry,
  RenderViewProps,
} from '@threadplane/react/render';

export function Panel({ props, children }: RenderViewProps) {
  return (
    <section className="jr-panel">
      <strong>{String(props['title'])}</strong>
      {children}
    </section>
  );
}

export function Line({ props }: RenderViewProps) {
  return <div className="jr-line">{String(props['text'])}</div>;
}

export function Metric({ props }: RenderViewProps) {
  return (
    <div className="jr-metric">
      {String(props['label'])}
      <strong>{String(props['value'])}</strong>
    </div>
  );
}

export function Field({ props, bindings, set }: RenderViewProps) {
  const path = bindings?.['name'];
  return (
    <label className="jr-field">
      Display name
      <input
        value={String(props['name'] ?? '')}
        readOnly={!path || !set}
        onChange={(event) => {
          if (path) set?.(path, event.currentTarget.value);
        }}
      />
    </label>
  );
}

export function Review({ props }: RenderViewProps) {
  return (
    <div className="jr-review">
      <span>#{String(props['number'])}</span>
      {String(props['name'])}
    </div>
  );
}

export function Draft({ props, emit }: RenderViewProps) {
  return (
    <div className="jr-draft">
      <strong>{String(props['title'])}</strong>
      <button type="button" onClick={() => emit?.('press')}>
        {String(props['label'])}
      </button>
    </div>
  );
}

export const registry: ReactRenderRegistry = {
  Panel,
  Line,
  Metric,
  Field,
  Review,
  Draft,
};
