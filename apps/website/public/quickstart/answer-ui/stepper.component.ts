import { Component, input } from '@angular/core';
import { answerUi, type RangeControl } from '@threadplane/answer-ui/angular/chat';

@Component({
  selector: 'app-stepper',
  template: `
    @let c = control();
    <div class="seat-stepper" role="group" [attr.aria-label]="c.label">
      <span>{{ c.label }}</span>
      <button type="button" [disabled]="c.disabled || c.value <= c.min"
        (click)="c.change(c.value - c.step)">Less</button>
      <output>{{ c.display ?? c.value }}</output>
      <button type="button" [disabled]="c.disabled || c.value >= c.max"
        (click)="c.change(c.value + c.step)">More</button>
    </div>
  `,
})
export class StepperComponent {
  readonly control = input.required<RangeControl>();
}

export const answers = answerUi({ components: { range: StepperComponent } });
