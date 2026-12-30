import { createComponent, type ComponentRef } from '@angular/core';
import {
  RenderSpecComponent,
  signalStateStore,
} from '@threadplane/angular/render';
import { useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { functions, handlers } from '../public/quickstart/render/examples';
import { registry } from '../public/quickstart/render/angular-examples';
import {
  guideState,
  guideStatePaths,
  type ViewProps,
} from './guide-render-data';

export default function AngularGuide({
  spec,
  variant,
  report,
  onMount,
}: ViewProps) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ComponentRef<RenderSpecComponent>>(null);
  const [store] = useState(() => signalStateStore(guideState(variant)));
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(RenderSpecComponent, {
      environmentInjector: app.injector,
    });
    ref.setInput('functions', functions);
    ref.setInput('handlers', handlers(report));
    ref.setInput('store', store);
    ref.instance.events.subscribe((event) => {
      if (event.type !== 'lifecycle') return;
      if (event.event === 'mounted') onMount?.();
      if (event.elementKey === 'latency') report('latency · ' + event.event);
    });
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    view.current = ref;
    return () => {
      view.current = null;
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, report, store, onMount]);

  useLayoutEffect(() => {
    const ref = view.current;
    if (!ref) return;
    store.update(guideStatePaths(variant));
    ref.setInput('registry', registry);
    ref.setInput('spec', spec);
    ref.changeDetectorRef.detectChanges();
  }, [app, spec, variant, store]);
  return <div ref={host} />;
}
