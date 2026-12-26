import { Component, input } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent, views } from '@threadplane/angular/chat';
import { a2uiRenderer } from '@threadplane/angular/chat/a2ui';
import { off } from './messages';

@Component({ selector: 'app-card', template: `<h3>{{ title() }}</h3>` })
class Card {
  readonly title = input('');
}

@Component({
  selector: 'app-chat',
  imports: [ChatComponent],
  template: `
    <chat
      [agent]="agent"
      [views]="views"
      [a2ui]="a2ui"
      [answerUi]="answerUi"
    />
  `,
  styles: ':host { display: block; height: 100vh; }',
})
export class Page {
  protected readonly agent = injectAgent();
  protected readonly views = views({ Card });
  protected readonly a2ui = a2uiRenderer();
  // Options for other formats leave Answer UI on. Only `false` turns it off.
  protected readonly answerUi = off ? false : undefined;
}
