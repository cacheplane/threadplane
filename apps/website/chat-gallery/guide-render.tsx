import { lazy, useLayoutEffect, useMemo, useState } from 'react';
import { createRenderState } from '@threadplane/content/render-state';
import {
  RenderSpec,
  type ReactRenderRegistry,
} from '@threadplane/react/render';
import {
  functions,
  tripHandlers,
  tripSpec,
  tripState,
  type Selection,
  type ViewProps,
} from './guide-render-data';

const AngularTrip = lazy(() => import('./guide-render-angular'));
const Surface = lazy(() => import('./guide-render-surface'));

const registry: ReactRenderRegistry = {
  Heading: ({ props }) => <h2>{String(props['title'])}</h2>,
  Tickets: ({ props }) => (
    <div className="trip-total">
      Admission<strong>{String(props['total'])}</strong>
    </div>
  ),
  Day: ({ props, children }) => (
    <div className="trip-day">
      <h2>{String(props['title'])}</h2>
      {children}
    </div>
  ),
  Stop: ({ props, emit }) => (
    <div className="render-stop">
      <time>{String(props['time'])}</time>
      <strong>{String(props['name'])}</strong>
      {props['label'] && (
        <button type="button" onClick={() => emit?.('press')}>
          {String(props['label'])}
        </button>
      )}
    </div>
  ),
};

const compact: ReactRenderRegistry = {
  Stop: ({ props }) => (
    <div className="trip-line">
      <time>{String(props['time'])}</time>
      {String(props['name'])}
    </div>
  ),
};

function ReactTrip({ spec, variant, report }: ViewProps) {
  const [store] = useState(() =>
    createRenderState({ ...tripState(variant), ...spec?.state })
  );
  useLayoutEffect(() => {
    const values = tripState(variant);
    store.set('/name', values.name);
    store.set('/guests', values.guests);
    if (spec?.state) store.set('/stops', spec.state['stops']);
  }, [spec, variant, store]);
  return (
    <RenderSpec
      spec={spec}
      registry={variant === 'compact' ? compact : registry}
      functions={functions}
      handlers={tripHandlers(report)}
      store={store}
      onEvent={(event) => {
        if (event.type === 'lifecycle' && event.elementKey === 'morning')
          report('morning · ' + event.event);
      }}
    />
  );
}

export default function GuideRender({ framework, guide, variant }: Selection) {
  const spec = useMemo(
    () => tripSpec({ framework, guide, variant }),
    [framework, guide, variant]
  );
  const [result, report] = useState('');
  const View = framework === 'angular' ? AngularTrip : ReactTrip;
  const actions = guide === 'events';
  const lifecycle = guide === 'lifecycle';
  return (
    <div className={'native trip-preview ' + framework}>
      <div
        className="trip-print"
        data-scene={variant}
        hidden={variant === 'hide'}
      >
        {variant === 'surface' ? (
          <Surface framework={framework} />
        ) : (
          <View spec={spec} variant={variant} report={report} />
        )}
      </div>
      {(actions || lifecycle) && (
        <output>
          {actions && !result.startsWith(variant) ? 'No action yet' : result}
        </output>
      )}
    </div>
  );
}
