import { createComponent, type Type } from '@angular/core';
import type { Spec } from '@json-render/core';
import { useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import { App as Cards } from '../public/quickstart/render/angular-cards';
import { App as Plan } from '../public/quickstart/render/angular-plan';
import { App as Stock } from '../public/quickstart/render/angular-stock';

export default function AngularStarter({
  guide,
  mode,
  spec,
}: {
  guide: string;
  mode?: string;
  spec: Spec;
}) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const component: Type<Plan | Stock | Cards> =
      guide === 'installation' ? Stock : guide === 'quickstart' ? Plan : Cards;
    const ref = createComponent(component, {
      environmentInjector: app.injector,
    });
    host.current.appendChild(ref.location.nativeElement);
    ref.setInput('spec', spec);
    if (mode) ref.setInput('mode', mode);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, guide, mode, spec]);
  return <div ref={host} />;
}
