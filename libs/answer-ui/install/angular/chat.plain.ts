import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';

// Everything a chat needs. Answer UI has no registration and no dependency.
@Component({
  selector: 'app-chat',
  imports: [ChatComponent],
  template: '<chat [agent]="agent" />',
  styles: ':host { display: block; height: 100vh; }',
})
export class Page {
  protected readonly agent = injectAgent();
}
