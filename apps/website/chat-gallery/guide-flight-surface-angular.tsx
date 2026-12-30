import { createComponent, type ComponentRef } from '@angular/core';
import { A2uiSurfaceComponent } from '@threadplane/angular/a2ui';
import { useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import type { SurfaceProps } from './guide-flight-surface';

export { createA2uiSurfaceStore } from '@threadplane/angular/a2ui';

export function AngularSurface({ surface, store, variant }: SurfaceProps) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ComponentRef<A2uiSurfaceComponent> | null>(null);
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(A2uiSurfaceComponent, {
      environmentInjector: app.injector,
    });
    // Detaching an Angular view removes its host. Keep the React wrapper.
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    view.current = ref;
    return () => {
      view.current = null;
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app]);
  useLayoutEffect(() => {
    const ref = view.current;
    if (!ref) return;
    if (variant === 'live') {
      ref.setInput('runtime', store.runtime);
      ref.setInput('surfaceId', surface.surfaceId);
    } else if (variant === 'snapshot') {
      ref.setInput('surface', surface);
    } else {
      ref.setInput('state', { surface, store });
    }
    ref.changeDetectorRef.detectChanges();
  }, [app, variant, store, surface]);
  return <div ref={host} />;
}
