import { lazy } from 'react';
import type { Spec } from '@json-render/core';
import type { RenderSpecData } from '@threadplane/react/render';
import { incident, review } from '../public/quickstart/render/cards';
import Cards from '../public/quickstart/render/react-cards';
import { plan } from '../public/quickstart/render/plan';
import Plan from '../public/quickstart/render/react-plan';
import Stock from '../public/quickstart/render/react-stock';
import type { Selection } from './guide-render-data';

const AngularStarter = lazy(() => import('./guide-starter-angular'));

const single = {
  root: plan.root,
  elements: {
    day: { ...plan.elements.day, children: ['garden'] },
    garden: plan.elements.garden,
  },
};

function stock(available: boolean) {
  return {
    root: 'item',
    elements: { item: { type: 'Stock', props: { available } } },
  };
}

function snapshot(variant: string): Spec & RenderSpecData {
  const { incident: root, status } = incident.elements;
  if (variant === 'card')
    return { root: 'incident', elements: { incident: root } };
  if (variant === 'status')
    return { root: 'incident', elements: { incident: root, status } };
  return incident;
}

function CardExample({ guide, framework, variant }: Selection) {
  const streaming = guide === 'specs';
  const spec: Spec & RenderSpecData = streaming ? snapshot(variant) : review;
  const mode =
    variant === 'plain' || variant === 'missing' ? variant : 'registered';
  const target =
    mode === 'registered'
      ? 'Badge'
      : mode === 'missing'
      ? 'No view'
      : 'PlainBadge';
  return (
    <div className={'native renderer-start ' + framework}>
      <div className="report-example" data-report={spec.root}>
        {streaming ? (
          <div className="report-tree">
            <div>
              <b>{spec.root}</b>
              {spec.elements[spec.root].type}
            </div>
            {spec.elements[spec.root].children?.map((key) => (
              <div key={key} data-waiting={!spec.elements[key]}>
                <b>{key}</b>
                {spec.elements[key]?.type ?? 'Waiting'}
              </div>
            ))}
          </div>
        ) : (
          <div className="report-lookup">
            <div>
              <b>type</b>Badge
            </div>
            <span aria-hidden="true">→</span>
            <div data-waiting={mode === 'missing'}>
              <b>
                {mode === 'plain' && framework === 'react'
                  ? 'fallback'
                  : 'component'}
              </b>
              {target}
            </div>
          </div>
        )}
        {framework === 'angular' ? (
          <AngularStarter guide={guide} mode={mode} spec={spec} />
        ) : (
          <Cards spec={spec} mode={mode} />
        )}
      </div>
    </div>
  );
}

export default function Starter({ guide, framework, variant }: Selection) {
  if (guide === 'specs' || guide === 'registry')
    return (
      <CardExample guide={guide} framework={framework} variant={variant} />
    );
  const installation = guide === 'installation';
  const spec = installation
    ? stock(variant === 'available')
    : variant === 'one'
    ? single
    : plan;
  const App = installation ? Stock : Plan;
  return (
    <div className={'native renderer-start ' + framework}>
      <div
        key={variant}
        className={installation ? 'stock-example' : 'plan-example'}
      >
        {framework === 'angular' ? (
          <AngularStarter guide={guide} spec={spec} />
        ) : (
          <App spec={spec} />
        )}
      </div>
    </div>
  );
}
