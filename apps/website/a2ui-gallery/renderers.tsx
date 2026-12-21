import {
  createComponent,
  type ApplicationRef,
  type Provider,
} from '@angular/core';
import { createA2uiRuntime, type RuntimeOptions } from '@threadplane/a2ui';
import {
  A2uiSurfaceComponent,
  type A2uiV1Catalogs as AngularViews,
} from '@threadplane/angular/a2ui';
import {
  A2uiSurface,
  type A2uiV1Catalogs as ReactViews,
  type A2uiV1SurfaceProps,
} from '@threadplane/react/a2ui';
import { useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { basicExamples } from './basic';
import type { Example } from './examples';

export interface Catalog {
  name: 'Basic' | 'Foundation';
  examples: Example[];
  providers: Provider[];
  angular: { runtime?: RuntimeOptions; catalogs?: AngularViews };
  react: { runtime?: RuntimeOptions; catalogs?: ReactViews };
  View: ComponentType<A2uiV1SurfaceProps>;
}
export const basic: Catalog = {
  name: 'Basic',
  examples: basicExamples,
  providers: [],
  angular: {},
  react: {},
  View: A2uiSurface,
};

export interface Session {
  app: ApplicationRef;
  catalog: Catalog;
}

interface PairProps extends Session {
  theme: string;
  example: Example;
  onAction: (message: string) => void;
}

// Create isolated sessions from the same wire message. Neither column
// subscribes to the other one's local edits, actions or validation state.
export function Pair({ app, catalog, example, onAction, theme }: PairProps) {
  const host = useRef<HTMLDivElement>(null);
  const { frame, name } = example;
  const { surfaceId } = frame.createSurface;
  const { View } = catalog;
  const [reactRuntime, setReactRuntime] =
    useState<ReturnType<typeof createA2uiRuntime>>();
  useLayoutEffect(() => {
    if (!host.current) return;
    function session(renderer: string, options?: RuntimeOptions) {
      const runtime = createA2uiRuntime({
        ...options,
        send(message) {
          if ('action' in message)
            onAction(
              renderer + ' · ' + message.action.name + ' action received'
            );
        },
      });
      runtime.apply(frame);
      return runtime;
    }
    const angular = session('Angular', catalog.angular.runtime);
    const react = session('React', catalog.react.runtime);
    const ref = createComponent(A2uiSurfaceComponent, {
      environmentInjector: app.injector,
      hostElement: host.current,
    });
    ref.setInput('surfaceId', surfaceId);
    ref.setInput('runtime', angular);
    if (catalog.angular.catalogs)
      ref.setInput('catalogs', catalog.angular.catalogs);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    setReactRuntime(react);
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
      angular.dispose();
      react.dispose();
    };
  }, [app, catalog, frame, onAction, surfaceId]);
  return (
    <div className="pair cells">
      <div className="cell" role="group" aria-label={'Angular ' + name}>
        <div className="native angular" ref={host} />
      </div>
      <div className="cell" role="group" aria-label={'React ' + name}>
        <div className="native react" data-theme={theme}>
          {reactRuntime && (
            <View
              runtime={reactRuntime}
              surfaceId={surfaceId}
              catalogs={catalog.react.catalogs}
            />
          )}
        </div>
      </div>
    </div>
  );
}
