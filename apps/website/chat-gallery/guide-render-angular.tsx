import {
  Component,
  createComponent,
  input,
  type ComponentRef,
} from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry,
  RenderElementComponent,
  RenderSpecComponent,
  signalStateStore,
} from '@threadplane/angular/render';
import { useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import {
  functions,
  tripHandlers,
  tripState,
  type ViewProps,
} from './guide-render-data';

@Component({
  template: `<div class="render-stop">
    <time>{{ time() }}</time
    ><strong>{{ name() }}</strong> @if (label()) {
    <button type="button" (click)="emit()('press')">{{ label() }}</button> }
  </div>`,
})
class Stop {
  readonly time = input.required<string>();
  readonly name = input.required<string>();
  readonly label = input<string>();
  readonly emit = input.required<(event: string) => void>();
}

@Component({
  template: `<div class="trip-line">
    <time>{{ time() }}</time
    >{{ name() }}
  </div>`,
})
class CompactStop {
  readonly time = input.required<string>();
  readonly name = input.required<string>();
}

@Component({
  imports: [RenderElementComponent],
  template: `<div class="trip-day">
    <h2>{{ title() }}</h2>
    @for (key of childKeys(); track key) {
    <render-element [elementKey]="key" [spec]="spec()" />
    }
  </div>`,
})
class Day {
  readonly title = input.required<string>();
  readonly childKeys = input.required<string[]>();
  readonly spec = input.required<Spec>();
}

@Component({ template: '<h2>{{ title() }}</h2>' })
class Heading {
  readonly title = input.required<string>();
}

@Component({
  template:
    '<div class="trip-total">Admission<strong>{{ total() }}</strong></div>',
})
class Tickets {
  readonly total = input.required<string>();
}

const registry = defineAngularRegistry({ Day, Stop, Heading, Tickets });
const compact = defineAngularRegistry({ Stop: CompactStop });

export default function AngularTrip({ spec, variant, report }: ViewProps) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ComponentRef<RenderSpecComponent>>(null);
  const [store] = useState(() => signalStateStore(tripState(variant)));
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(RenderSpecComponent, {
      environmentInjector: app.injector,
    });
    ref.setInput('functions', functions);
    ref.setInput('handlers', tripHandlers(report));
    ref.setInput('store', store);
    ref.instance.events.subscribe((event) => {
      if (event.type === 'lifecycle' && event.elementKey === 'morning')
        report('morning · ' + event.event);
    });
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    view.current = ref;
    return () => {
      view.current = null;
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, report, store]);

  useLayoutEffect(() => {
    const ref = view.current;
    if (!ref) return;
    const values = tripState(variant);
    store.set('/name', values.name);
    store.set('/guests', values.guests);
    if (spec?.state) store.set('/stops', spec.state['stops']);
    ref.setInput('registry', variant === 'compact' ? compact : registry);
    ref.setInput('spec', spec);
    ref.changeDetectorRef.detectChanges();
  }, [app, spec, variant, store]);
  return <div ref={host} />;
}
