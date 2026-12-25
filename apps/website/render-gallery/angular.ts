import { Component, Directive, computed, input } from '@angular/core';
import type { Spec } from '@json-render/core';
import {
  defineAngularRegistry,
  injectRenderHost,
  RenderElementComponent,
} from '@threadplane/angular/render';
import { heights, type Point, type Name } from './examples';

@Directive()
abstract class Container {
  readonly spec = input.required<Spec>();
  readonly childKeys = input<string[]>([]);
}
const children = `@for (key of childKeys(); track key) {
  <render-element [spec]="spec()" [elementKey]="key" />
}`;

@Component({
  imports: [RenderElementComponent],
  template: `<div class="trip-card stack">
    <div>
      <h3>{{ title() }}</h3>
      <p>{{ subtitle() }}</p>
    </div>
    ${children}
  </div>`,
})
class Card extends Container {
  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
}
@Component({
  imports: [RenderElementComponent],
  template: `<div class="stack">${children}</div>`,
})
class Stack extends Container {}

@Directive()
abstract class Control<T> {
  readonly label = input.required<string>();
  readonly value = input.required<T>();
  readonly bindings = input.required<Record<string, string>>();
  private readonly host = injectRenderHost();
  write(value: T) {
    this.host.set(this.bindings().value, value);
  }
}

@Component({
  template: `<div class="chart" role="group" [attr.aria-label]="label()">
    <div class="line">
      <strong>{{ label() }}</strong
      ><span
        >{{ points()[value()].label }} · €{{ points()[value()].amount }}</span
      >
    </div>
    <div class="bars">
      @for (point of points(); track point.label; let index = $index) {
      <button
        type="button"
        [attr.aria-pressed]="value() === index"
        [attr.aria-label]="point.label + ' €' + point.amount"
        (click)="write(index)"
      >
        <span [style.height.%]="sizes()[index]"></span>{{ point.label }}
      </button>
      }
    </div>
  </div>`,
})
class BarChart extends Control<number> {
  readonly points = input.required<Point[]>();
  readonly sizes = computed(() => heights(this.points()));
}

const checkbox = `<label class="check">
  <input #control type="checkbox" [checked]="value()" (change)="write(control.checked)" />
  <span>{{label()}}</span>
</label>`;
@Component({ template: checkbox })
class Checkbox extends Control<boolean> {}
@Component({ template: `<div class="task">${checkbox}</div>` })
class Task extends Control<boolean> {}

@Component({
  template: `<button
    class="save"
    type="button"
    [disabled]="disabled()"
    (click)="host.emit('press')"
  >
    {{ label() }}
  </button>`,
})
class Button {
  readonly label = input.required<string>();
  readonly disabled = input(false);
  readonly host = injectRenderHost();
}
@Component({
  template: `<label class="field"
    >{{ label() }}
    <input
      #control
      type="text"
      [value]="value()"
      (input)="write(control.value)"
    />
  </label>`,
})
class TextField extends Control<string> {}
@Component({
  template: `<label class="field"
    >{{ label() }}
    <select #control (change)="write(control.value)">
      @for (option of options(); track option) {
      <option [value]="option" [selected]="option === value()">
        {{ option }}
      </option>
      }
    </select>
  </label>`,
})
class Select extends Control<string> {
  readonly options = input.required<string[]>();
}

@Directive()
abstract class Bounded extends Control<number> {
  readonly min = input.required<number>();
  readonly max = input.required<number>();
}
@Component({
  template: `<div class="line" role="group" [attr.aria-label]="label()">
    <span>{{ label() }}</span>
    <div class="stepper">
      <button
        type="button"
        [attr.aria-label]="'Decrease ' + label()"
        [disabled]="value() <= min()"
        (click)="write(value() - 1)"
      >
        −
      </button>
      <output>{{ value() }}</output>
      <button
        type="button"
        [attr.aria-label]="'Increase ' + label()"
        [disabled]="value() >= max()"
        (click)="write(value() + 1)"
      >
        +
      </button>
    </div>
  </div>`,
})
class Stepper extends Bounded {}
@Component({
  template: `<label class="field">
    <span class="line"
      >{{ label() }}<span>€{{ value() }}</span></span
    >
    <input
      #control
      type="range"
      [min]="min()"
      [max]="max()"
      [value]="value()"
      (input)="write(control.valueAsNumber)"
    />
  </label>`,
})
class Slider extends Bounded {}

@Component({
  template: `<div class="line">
    {{ label() }}<strong class="stat" aria-live="polite">{{ value() }}</strong>
  </div>`,
})
class StatCard {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
}
@Component({
  template: `<label class="field">
    <span class="line"
      >{{ label() }} <span>{{ value() }}%</span></span
    >
    <progress [value]="value()" max="100"></progress>
  </label>`,
})
class Progress {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
}
@Component({ template: '<span class="badge">{{text()}}</span>' })
class Badge {
  readonly text = input.required<string>();
}
@Component({ template: '<h3>{{text()}}</h3>' })
class Heading {
  readonly text = input.required<string>();
}
@Component({ template: '<p>{{text()}}</p>' })
class Text {
  readonly text = input.required<string>();
}
@Component({ template: '<hr />' })
class Divider {}

export const registry = defineAngularRegistry({
  Card,
  BarChart,
  Task,
  Button,
  TextField,
  Select,
  Checkbox,
  Stepper,
  Slider,
  StatCard,
  Badge,
  Progress,
  Heading,
  Text,
  Stack,
  Divider,
} satisfies Record<Exclude<Name, 'PendingFallback'>, unknown>);
