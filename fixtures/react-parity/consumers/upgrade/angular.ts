import { Component } from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { a2uiRenderer } from '@threadplane/angular/a2ui';
import { createSession } from '@threadplane/langgraph';
import { negotiation } from './contract.js';

@Component({
  standalone: true,
  imports: [ChatComponent],
  providers: [
    provideAgent({
      createSession: async (context) =>
        createSession({
          ...context,
          ...negotiation,
          apiUrl: '/api',
          assistantId: 'trip',
        }),
    }),
  ],
  template: `<chat [agent]="agent" [a2ui]="renderer" />`,
})
export class TripChat {
  readonly agent = injectAgent();
  readonly renderer = a2uiRenderer();
}
