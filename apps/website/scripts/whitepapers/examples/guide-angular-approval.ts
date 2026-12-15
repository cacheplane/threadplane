import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatComponent,
  ChatInterruptTemplateDirective,
} from '@threadplane/angular/chat';

@Component({
  selector: 'app-trip-planner',
  standalone: true,
  imports: [ChatComponent, ChatInterruptTemplateDirective],
  template: `
    <chat [agent]="agent">
      <ng-template chatInterruptTemplate>
        @for (pause of agent.interrupts(); track pause.id) {
          <section aria-label="Approval required">
            <p>The agent is waiting for your decision.</p>
            <button (click)="answer(pause.id, true)">Approve</button>
            <button (click)="answer(pause.id, false)">Decline</button>
          </section>
        }
      </ng-template>
    </chat>
  `,
})
export class TripPlanner {
  protected readonly agent = injectAgent();

  protected answer(interruptId: string, approved: boolean): void {
    // The value is the backend's contract. This graph reads { approved }.
    void this.agent.resume?.([
      { interruptId, status: 'resolved', value: { approved } },
    ]);
  }
}
