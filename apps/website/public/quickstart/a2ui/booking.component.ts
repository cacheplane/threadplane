import { Component, input, signal } from '@angular/core';
import { A2uiSurfaceComponent } from '@threadplane/angular/a2ui';
import { createBooking } from './booking';

@Component({
  selector: 'app-booking',
  imports: [A2uiSurfaceComponent],
  template: `
    <a2ui-surface [runtime]="runtime" surfaceId="booking" />
    <output style="white-space: pre-wrap">{{ lastAction() }}</output>
  `,
})
export class BookingComponent {
  readonly initial = input('');
  readonly lastAction = signal('No action yet');
  runtime!: ReturnType<typeof createBooking>;

  ngOnInit() {
    this.runtime = createBooking(this.initial(), value => this.lastAction.set(value));
  }

  ngOnDestroy() {
    this.runtime.dispose();
  }
}
