import type { Framework } from './types';

const angularChat = (
  a2ui = false
) => `import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';${
  a2ui ? "\nimport { a2uiRenderer } from '@threadplane/angular/a2ui';" : ''
}

@Component({
  selector: 'app-conversation',
  imports: [ChatComponent],
  template: \`${
    a2ui
      ? '<chat [agent]="agent" [a2ui]="surfaces" />'
      : '<chat [agent]="agent" />'
  }\`,
})
export class Conversation {
  readonly agent = injectAgent();${
    a2ui ? '\n  readonly surfaces = a2uiRenderer();' : ''
  }
}`;
const reactChat = (
  a2ui = false
) => `import type { AgentSession } from '@threadplane/core';
import {${
  a2ui ? '\n  Chat, type MessageGenerativeUi,\n' : ' Chat '
}} from '@threadplane/react/chat';${
  a2ui
    ? `
import {
  A2uiMessageSurfaces,
} from '@threadplane/react/a2ui';
import '@threadplane/react/a2ui/styles.css';

const ui: MessageGenerativeUi = {
  renderA2ui: content => (
    <A2uiMessageSurfaces
      content={content}
      onAction={message => console.log(message.action)}
    />
  ),
};`
    : ''
}

export function Conversation(
  { session }: { session: AgentSession }
) {
  return <Chat session={session}${a2ui ? ' generativeUi={ui}' : ''} />;
}`;

export function chatCode(framework: Framework, a2ui = false) {
  const source = framework === 'angular' ? angularChat(a2ui) : reactChat(a2ui);
  if (a2ui) return source;
  return `// Answer UI in Chat requires
// @threadplane/${framework} >= 0.5.0-rc.6
${source}`;
}
