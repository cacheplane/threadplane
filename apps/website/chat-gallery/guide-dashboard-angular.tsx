import { createComponent, type ComponentRef } from '@angular/core';
import {
  defineAngularRegistry,
  RenderSpecComponent,
  signalStateStore,
} from '@threadplane/angular/render';
import { useLayoutEffect, useRef, useState } from 'react';
import { BarChart, LineChart } from '../public/quickstart/angular-charts';
import { useApplication } from '../galleries/application';
import type { Selection } from './guide-render-data';
import { dashboard, morning } from './guide-dashboard-data';

const registry = defineAngularRegistry({ BarChart, LineChart });

export default function AngularDashboard({
  variant,
}: Pick<Selection, 'variant'>) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ComponentRef<RenderSpecComponent>>(null);
  const [store] = useState(() => signalStateStore({ delays: morning }));
  const { spec, values } = dashboard(variant);

  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(RenderSpecComponent, {
      environmentInjector: app.injector,
    });
    ref.setInput('registry', registry);
    ref.setInput('store', store);
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    view.current = ref;
    return () => {
      view.current = null;
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, store]);

  useLayoutEffect(() => {
    store.set('/delays', values);
    view.current?.setInput('spec', spec);
    view.current?.changeDetectorRef.detectChanges();
  }, [app, spec, store, values]);
  return <div ref={host} />;
}
