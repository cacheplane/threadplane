import { Component, input } from '@angular/core';
import type { Spec } from '@json-render/core';
import { RenderElementComponent } from '@threadplane/angular/render';

@Component({
  imports: [RenderElementComponent],
  template: `
    <h2>{{ title() }}</h2>
    @for (key of childKeys(); track key) {
      <render-element [elementKey]="key" [spec]="spec()" />
    }
  `,
})
export class Day {
  readonly title = input.required<string>();
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
}

@Component({
  template: `
    <button type="button" (click)="emit()('press')">
      <time>{{ time() }}</time> {{ name() }}
    </button>
  `,
})
export class Stop {
  readonly time = input.required<string>();
  readonly name = input.required<string>();
  readonly emit = input.required<(event: string) => void>();
}
