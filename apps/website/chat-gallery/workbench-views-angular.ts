import {
  Component,
  createComponent,
  input,
  type ComponentRef,
} from '@angular/core';
import { A2uiV1SurfaceComponent } from '@threadplane/angular/a2ui';
import {
  defineAngularRegistry,
  RenderSpecComponent,
} from '@threadplane/angular/render';
import { createElement, useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import type { ViewProps } from './workbench-views';

@Component({
  template: `
    @for (stop of stops(); track stop[0]) {
      <p class="stop"><time>{{ stop[0] }}</time> {{ stop[1] }}</p>
    }
  `,
})
class Itinerary {
  readonly stops = input.required<string[][]>();
}

const registry = defineAngularRegistry({ Itinerary });
type View = RenderSpecComponent | A2uiV1SurfaceComponent;

export default function AngularView(props: ViewProps) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ComponentRef<View>>(null);
  const picker = 'runtime' in props;

  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const options = {
      environmentInjector: app.injector,
      hostElement: host.current,
    };
    const ref = picker
      ? createComponent(A2uiV1SurfaceComponent, options)
      : createComponent(RenderSpecComponent, options);
    if (picker) ref.setInput('surfaceId', 'visit');
    else ref.setInput('registry', registry);
    app.attachView(ref.hostView);
    view.current = ref;
    return () => {
      view.current = null;
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, picker]);

  useLayoutEffect(() => {
    const ref = view.current;
    if (!ref) return;
    if ('runtime' in props) ref.setInput('runtime', props.runtime);
    else ref.setInput('spec', props.spec);
    ref.changeDetectorRef.detectChanges();
  }, [app, props]);

  return createElement('div', { className: 'native angular', ref: host });
}
