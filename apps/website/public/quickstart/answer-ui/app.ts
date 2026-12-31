import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { replyFrom } from './scripted-reply';

@Component({
  selector: 'app-root',
  styles: [':host { display: block; height: 100dvh; }'],
  imports: [ChatComponent],
  providers: [
    provideFakeAgent({ session: { onSubmit: replyFrom('/answer.md') } }),
  ],
  template: `<chat [agent]="agent" />`,
})
export class App {
  protected readonly agent = injectAgent();
}
