import { lazy, useLayoutEffect, useState } from 'react';
import { createRenderState } from '@threadplane/content/render-state';
import {
  RenderSpec,
  type ReactRenderRegistry,
} from '@threadplane/react/render';
import { BarChart, LineChart } from '../public/quickstart/react-charts';
import type { Selection } from './guide-render-data';
import { dashboard, morning } from './guide-dashboard-data';

const AngularDashboard = lazy(() => import('./guide-dashboard-angular'));

const registry: ReactRenderRegistry = {
  BarChart: ({ props }) => (
    <BarChart label={props['label']} values={props['values']} />
  ),
  LineChart: ({ props }) => (
    <LineChart label={props['label']} values={props['values']} />
  ),
};

function ReactDashboard({ variant }: Pick<Selection, 'variant'>) {
  const { spec, values } = dashboard(variant);
  const [store] = useState(() => createRenderState({ delays: morning }));
  useLayoutEffect(() => {
    store.set('/delays', values);
  }, [store, values]);
  return <RenderSpec spec={spec} registry={registry} store={store} />;
}

export default function Dashboard({ framework, variant }: Selection) {
  const View = framework === 'angular' ? AngularDashboard : ReactDashboard;
  return (
    <div className={'native flight-preview ' + framework}>
      <div className="flight-paper" aria-live="polite" aria-atomic="true">
        <View variant={variant} />
      </div>
    </div>
  );
}
