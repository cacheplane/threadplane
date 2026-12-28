import {
  createComponent,
  type ApplicationRef,
  type Provider,
} from '@angular/core';
import {
  createA2uiRuntime,
  type Outbound,
  type RuntimeOptions,
} from '@threadplane/a2ui';
import {
  A2uiSurfaceComponent,
  type A2uiV1Catalogs as AngularViews,
} from '@threadplane/angular/a2ui';
import {
  A2uiSurface,
  type A2uiV1Catalogs as ReactViews,
  type A2uiV1SurfaceProps,
} from '@threadplane/react/a2ui';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { PreviewHeader } from '../galleries/gallery';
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
  framework?: 'angular' | 'react';
  controls?: ReactNode;
  onRuntime?: (runtime: ReturnType<typeof createA2uiRuntime>) => void;
  onSend?: (message: Outbound) => void;
}

// Each mounted renderer owns the edits, actions and validation for its message.
function session(
  renderer: string,
  options: RuntimeOptions | undefined,
  frame: Example['frame'],
  onAction: PairProps['onAction'],
  onSend?: PairProps['onSend']
) {
  const runtime = createA2uiRuntime({
    ...options,
    send(message) {
      if (onSend) onSend(message);
      else if ('action' in message)
        onAction(renderer + ' · ' + message.action.name + ' action received');
    },
  });
  runtime.apply(frame);
  return runtime;
}

function AngularPreview({
  app,
  catalog,
  example: { frame },
  onRuntime,
  onSend,
  onAction,
}: PairProps) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host.current) return;
    const angular = session(
      'Angular',
      catalog.angular.runtime,
      frame,
      onAction,
      onSend
    );
    onRuntime?.(angular);
    const ref = createComponent(A2uiSurfaceComponent, {
      environmentInjector: app.injector,
      hostElement: host.current,
    });
    ref.setInput('surfaceId', frame.createSurface.surfaceId);
    ref.setInput('runtime', angular);
    if (catalog.angular.catalogs)
      ref.setInput('catalogs', catalog.angular.catalogs);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
      angular.dispose();
    };
  }, [app, catalog, frame, onAction, onRuntime, onSend]);
  return <div className="native angular" ref={host} />;
}

function ReactPreview({
  catalog,
  example: { frame },
  onRuntime,
  onSend,
  onAction,
  theme,
}: PairProps) {
  const { View } = catalog;
  const [runtime, setRuntime] =
    useState<ReturnType<typeof createA2uiRuntime>>();
  useLayoutEffect(() => {
    const react = session(
      'React',
      catalog.react.runtime,
      frame,
      onAction,
      onSend
    );
    onRuntime?.(react);
    setRuntime(react);
    return () => react.dispose();
  }, [catalog, frame, onAction, onRuntime, onSend]);
  return (
    <div className="native react" data-theme={theme}>
      {runtime && (
        <View
          runtime={runtime}
          surfaceId={frame.createSurface.surfaceId}
          catalogs={catalog.react.catalogs}
        />
      )}
    </div>
  );
}

export function Pair(props: PairProps) {
  const {
    framework,
    controls,
    example: { name },
  } = props;
  return (
    <>
      <PreviewHeader controls={controls} />
      <div className="pair cells">
        {framework !== 'react' && (
          <div className="cell" role="group" aria-label={'Angular ' + name}>
            <AngularPreview {...props} />
          </div>
        )}
        {framework !== 'angular' && (
          <div className="cell" role="group" aria-label={'React ' + name}>
            <ReactPreview {...props} />
          </div>
        )}
      </div>
    </>
  );
}
