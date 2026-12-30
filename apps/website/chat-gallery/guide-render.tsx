import { lazy, useLayoutEffect, useMemo, useState, useReducer } from 'react';
import { createRenderState } from '@threadplane/content/render-state';
import { RenderSpec } from '@threadplane/react/render';
import {
  guideSpec,
  guideState,
  guideStatePaths,
  type Selection,
  type ViewProps,
} from './guide-render-data';
import { functions, handlers } from '../public/quickstart/render/examples';
import { registry } from '../public/quickstart/render/react-examples';

const AngularGuide = lazy(() => import('./guide-render-angular'));
const Comparison = lazy(() => import('./guide-render-surface'));
const Dashboard = lazy(() => import('./guide-dashboard'));
const Starter = lazy(() => import('./guide-starter'));

function ReactGuide({ spec, variant, report, onMount }: ViewProps) {
  const [store] = useState(() => createRenderState(guideState(variant)));
  useLayoutEffect(() => {
    store.update(guideStatePaths(variant));
  }, [variant, store]);
  return (
    <RenderSpec
      spec={spec}
      registry={registry}
      functions={functions}
      handlers={handlers(report)}
      store={store}
      onEvent={(event) => {
        if (event.type !== 'lifecycle') return;
        if (event.event === 'mounted') onMount?.();
        if (event.elementKey === 'latency') report('latency · ' + event.event);
      }}
    />
  );
}

export default function GuideRender(selection: Selection) {
  if (
    ['quickstart', 'installation', 'specs', 'registry'].includes(
      selection.guide
    )
  )
    return <Starter {...selection} />;
  if (selection.guide === 'introduction' || selection.guide === 'how-it-works')
    return <Dashboard {...selection} />;
  if (selection.guide === 'json-render-vs-a2ui')
    return <Comparison {...selection} />;
  return <Example {...selection} />;
}

function Example({ framework, guide, variant }: Selection) {
  const spec = useMemo(
    () => guideSpec({ framework, guide, variant }),
    [framework, guide, variant]
  );
  const [result, report] = useState('');
  const [mounts, onMount] = useReducer((value: number) => value + 1, 0);
  const View = framework === 'angular' ? AngularGuide : ReactGuide;

  const actions = guide === 'events';
  const lifecycle = guide === 'lifecycle';
  const { builds, reviews, showDetail } = guideState(variant);
  return (
    <div className={'native jr-example ' + framework} data-topic={guide}>
      <div className="jr-card" data-scene={variant} hidden={variant === 'hide'}>
        <View
          spec={spec}
          variant={variant}
          report={report}
          onMount={lifecycle ? onMount : undefined}
        />
      </div>
      {guide === 'element-rendering' && (
        <code>/showDetail = {String(showDetail)}</code>
      )}
      {guide === 'computed-functions' && <code>{builds} × 6 min / build</code>}
      {guide === 'repeat-loops' && (
        <code>
          /reviews · {reviews.length} {reviews.length === 1 ? 'item' : 'items'}
        </code>
      )}
      {actions && (
        <output>{result.startsWith(variant) ? result : 'No action yet'}</output>
      )}
      {lifecycle && (
        <>
          {variant === 'hide' && <div className="jr-absent">spec = null</div>}
          <div className="jr-events">
            <output>{result}</output>
            <span>
              Mounts <b>{mounts}</b>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
