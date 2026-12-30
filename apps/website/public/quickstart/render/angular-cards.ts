import { Component, computed, input } from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry,
  RenderElementComponent,
  RenderSpecComponent,
} from '@threadplane/angular/render';
import { review } from './cards';

@Component({
  imports: [RenderElementComponent],
  template: `
    <article class="report-card">
      <strong>{{ title() }}</strong>
      @for (key of childKeys(); track key) {
        <render-element [elementKey]="key" [spec]="spec()" />
      }
    </article>
  `,
})
export class Card {
  readonly title = input('');
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
}

@Component({ template: '<span>{{ content() }}</span>' })
export class Text {
  readonly content = input('');
}

@Component({ template: '<span class="report-badge">{{ label() }}</span>' })
export class Badge {
  readonly label = input('');
}

@Component({ template: '<span>{{ label() }}</span>' })
export class PlainBadge {
  readonly label = input('');
}

const registries = {
  registered: defineAngularRegistry({ Card, Text, Badge }),
  missing: defineAngularRegistry({ Card, Text }),
  plain: defineAngularRegistry({ Card, Text, Badge: PlainBadge }),
};

@Component({
  selector: 'app-root',
  imports: [RenderSpecComponent],
  template: '<render-spec [spec]="spec()" [registry]="registry()" />',
})
export class App {
  readonly spec = input<Spec>(review);
  readonly mode = input<keyof typeof registries>('registered');
  readonly registry = computed(() => registries[this.mode()]);
}
