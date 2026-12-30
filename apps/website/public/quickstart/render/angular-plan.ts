import { Component, input, signal } from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry,
  RenderSpecComponent,
} from '@threadplane/angular/render';
import { plan } from './plan';
import { Day, Stop } from './views';

@Component({
  selector: 'app-root',
  imports: [RenderSpecComponent],
  template: `
    <article class="day-plan">
      <render-spec [spec]="spec()" [registry]="registry" [handlers]="handlers" />
      <output>{{ choice() }}</output>
    </article>
  `,
})
export class App {
  readonly spec = input<Spec>(plan);
  readonly registry = defineAngularRegistry({ Day, Stop });
  readonly choice = signal('Choose a stop');
  readonly handlers = {
    choose: ({ name }: Record<string, unknown>) =>
      this.choice.set('Selected · ' + String(name)),
  };
}
