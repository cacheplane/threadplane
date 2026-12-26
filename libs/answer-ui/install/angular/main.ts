import { Component, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { Page } from './chat';
import { messages, pieces } from './messages';

@Component({
  selector: 'app-root',
  imports: [Page],
  template: '<app-chat />',
})
class App {}

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideFakeAgent({ tokens: pieces, delayMs: 15, session: { messages } }),
  ],
}).catch((error) => console.error(error));
