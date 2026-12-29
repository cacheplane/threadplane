import { Component, input } from '@angular/core';
import { defineAngularRegistry, RenderSpecComponent } from '@threadplane/angular/render';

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

const morning = {
  root: 'morning',
  elements: {
    morning: {
      type: 'Itinerary',
      props: { stops: [['9:00 AM', 'Coffee on Burnside'], ['10:00 AM', 'Powell’s Books']] },
    },
  },
};

@Component({
  selector: 'app-root',
  imports: [RenderSpecComponent],
  template: `<render-spec [spec]="spec" [registry]="registry" />`,
})
export class App {
  readonly registry = defineAngularRegistry({ Itinerary });
  readonly spec = morning;
}
