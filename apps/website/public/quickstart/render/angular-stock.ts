import { Component, input } from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry, RenderSpecComponent,
} from '@threadplane/angular/render';

@Component({
  template: `
    <strong [style.color]="available() ? '#11634e' : '#963c1e'">
      {{ available() ? 'In stock' : 'Sold out' }}
    </strong>
  `,
})
class Stock {
  readonly available = input.required<boolean>();
}

const stock: Spec = {
  root: 'item',
  elements: {
    item: { type: 'Stock', props: { available: true } },
  },
};

@Component({
  selector: 'app-root',
  imports: [RenderSpecComponent],
  template: '<render-spec [spec]="spec()" [registry]="registry" />',
})
export class App {
  readonly spec = input<Spec>(stock);
  readonly registry = defineAngularRegistry({ Stock });
}
