import { Component, provideZonelessChangeDetection } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';

export const providers = [
  provideZonelessChangeDetection(),
  provideClientHydration(),
  provideRouter([]),
];

@Component({
  selector: 'app-root',
  imports: [ChatComponent],
  providers: [provideFakeAgent({ tokens: ['Hydrated reply'] })],
  template: `
    <chat id="empty" [agent]="agent" />
    <chat id="footer" [agent]="agent">
      <span chatInputFooter>Footer</span>
    </chat>
    <chat id="suggestions" [agent]="agent">
      <span chatWelcomeSuggestions>Suggestion</span>
    </chat>
    <chat id="both" [agent]="agent">
      <span chatInputFooter>Footer</span>
      <span chatWelcomeSuggestions>Suggestion</span>
    </chat>
  `,
})
export class App {
  readonly agent = injectAgent();
}
