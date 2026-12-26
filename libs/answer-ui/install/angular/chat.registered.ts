import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
// This file is copied into an app that has only the installed package.
import { answerUi } from '@threadplane/answer-ui/angular/chat';
import { accepts, staged } from './messages';

@Component({
  selector: 'app-chat',
  imports: [ChatComponent],
  template: '<chat [agent]="agent" [answerUi]="answers" />',
  styles: ':host { display: block; height: 100vh; }',
})
export class Page {
  protected readonly agent = injectAgent();
  protected readonly answers = answerUi({
    accepts,
    options: staged
      ? {
          loadRuntime: () =>
            import(
              /* @vite-ignore */ new URL('./runtime/index.js', document.baseURI)
                .href
            ),
        }
      : undefined,
  });
}
