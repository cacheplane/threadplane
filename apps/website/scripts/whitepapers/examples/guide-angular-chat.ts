import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';

@Component({
  selector: 'app-trip-planner',
  standalone: true,
  imports: [ChatComponent],
  template: `<chat [agent]="agent" placeholder="Where are you going?" />`,
})
export class TripPlanner {
  // Must run in an injection context: a field initializer or a constructor.
  protected readonly agent = injectAgent();
}
