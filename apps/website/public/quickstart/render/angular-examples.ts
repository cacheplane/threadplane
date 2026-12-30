import { Component, input } from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry,
  injectRenderHost,
  RenderElementComponent,
} from '@threadplane/angular/render';

@Component({
  imports: [RenderElementComponent],
  template: `
    <section class="jr-panel">
      <strong>{{ title() }}</strong>
      @for (key of childKeys(); track key) {
        <render-element [elementKey]="key" [spec]="spec()" />
      }
    </section>
  `,
})
export class Panel {
  readonly title = input('');
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
}

@Component({ template: '<div class="jr-line">{{ text() }}</div>' })
export class Line {
  readonly text = input('');
}

@Component({
  template: `
    <div class="jr-metric">
      {{ label() }}
      <strong>{{ value() }}</strong>
    </div>
  `,
})
export class Metric {
  readonly label = input('');
  readonly value = input<string | number>('');
}

@Component({
  template: `
    <label class="jr-field">Display name
      <input #field [value]="name()" (input)="write(field.value)" />
    </label>
  `,
})
export class Field {
  readonly name = input('');
  readonly bindings = input<Record<string, string>>({});
  private readonly host = injectRenderHost();

  write(value: string) {
    const path = this.bindings()['name'];
    if (path) this.host.set(path, value);
  }
}

@Component({
  template: '<div class="jr-review"><span>#{{ number() }}</span>{{ name() }}</div>',
})
export class Review {
  readonly number = input(0);
  readonly name = input('');
}

@Component({
  template: `
    <div class="jr-draft">
      <strong>{{ title() }}</strong>
      <button type="button" (click)="emit()('press')">{{ label() }}</button>
    </div>
  `,
})
export class Draft {
  readonly title = input('');
  readonly label = input('');
  readonly emit = input.required<(event: string) => void>();
}

export const registry = defineAngularRegistry({
  Panel, Line, Metric, Field, Review, Draft,
});
