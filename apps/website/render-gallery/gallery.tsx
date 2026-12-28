import { createComponent, type ApplicationRef } from '@angular/core';
import {
  RenderSpecComponent,
  type RenderEvent,
} from '@threadplane/angular/render';
import { RenderSpec } from '@threadplane/react/render';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gallery, PreviewHeader } from '../galleries/gallery';
import { catalog, functions, type Example } from './examples';
import { registry as angular } from './angular';
import { registry as react } from './react';

export function Pair({
  app,
  example: { spec, name },
  onAction,
  onEvent,
  framework,
  controls,
}: {
  app: ApplicationRef;
  example: Example;
  onAction: (message: string) => void;
  onEvent?: (event: RenderEvent) => void;
  framework?: 'angular' | 'react';
  controls?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useMemo(
    () => ({
      saveTrip: ({ city }: Record<string, unknown>) =>
        onAction(String(city) + ' trip saved in this demo'),
      loadFare: () => onAction('Fare loaded'),
    }),
    [onAction]
  );
  useLayoutEffect(() => {
    if (!host.current) return;
    const ref = createComponent(RenderSpecComponent, {
      hostElement: host.current,
      environmentInjector: app.injector,
    });
    ref.setInput('registry', angular);
    ref.setInput('spec', spec);
    ref.setInput('functions', functions);
    ref.setInput('handlers', handlers);
    if (onEvent) ref.instance.events.subscribe(onEvent);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, spec, handlers, framework, onEvent]);

  return (
    <>
      <PreviewHeader controls={controls} />
      <div className="pair cells">
        {framework !== 'react' && (
          <div className="cell" role="group" aria-label={'Angular ' + name}>
            <div className="native angular" ref={host} />
          </div>
        )}
        {framework !== 'angular' && (
          <div className="cell" role="group" aria-label={'React ' + name}>
            <div className="native react">
              <RenderSpec
                spec={spec}
                registry={react}
                functions={functions}
                handlers={handlers}
                onEvent={onEvent}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function usage({ name, spec }: Example) {
  const binding = name[0].toLowerCase() + name.slice(1) + 'Spec';
  const computed =
    name === 'Card' ? 'totalPrice' : name === 'TextField' ? 'greeting' : null;
  const action =
    name === 'Button'
      ? 'saveTrip'
      : name === 'PendingFallback'
      ? 'loadFare'
      : null;
  const option = computed ? 'functions' : action ? 'handlers' : null;
  const needs = computed
    ? ' and provide ' + computed + ' in functions'
    : action
    ? ' and handle ' + action + ' in handlers'
    : '';
  return {
    angular: `<render-spec
  [spec]="${binding}"
  [registry]="registry"${option ? '\n  [' + option + ']="' + option + '"' : ''}
/>`,
    react: `<RenderSpec
  spec={${binding}}
  registry={registry}${option ? '\n  ' + option + '={' + option + '}' : ''}
/>`,
    json: {
      value: spec,
      hint:
        `Use this spec as ${binding}. Register its views${needs}.` +
        (name === 'PendingFallback'
          ? ' The renderer shows its default placeholder until /fare is defined.'
          : ''),
    },
  };
}

const mount =
  new URL(import.meta.url).pathname.endsWith('/gallery.js') &&
  document.getElementById('app');
if (mount)
  createRoot(mount).render(
    <Gallery<Example, typeof catalog>
      library="render"
      initial={catalog}
      Pair={Pair}
      usage={usage}
    />
  );
