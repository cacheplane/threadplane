import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ChatComponent, mockAgent, ɵprovideMeasuredHistory } from '@threadplane/angular/chat';
const opts = new URLSearchParams(location.search);
const mode = opts.get('case');
const rich = mode === 'markdown';
const rows = Array.from({ length: mode === 'stress' ? 480 : 240 }, (_, i) => {
  const role = i % 2 ? ('user' as const) : ('assistant' as const);
  const prose =
    'A measured line of prose with **emphasis**, a [reference](#target) and inline `code`. '.repeat(3);
  return {
    id: 'm' + i,
    role,
    content:
      role === 'user'
        ? 'Question ' + i + '. ' + 'Please give a concise explanation. '.repeat(6)
        : rich
        ? [
            '## Result ' + i,
            prose,
            '- Item one\n- Item two',
            '| Key | Value |\n| --- | --- |\n| A | ' + i + ' |',
            '```typescript\nconst row = ' + i + ';\n// ' + 'wide '.repeat(50) + '\n```',
            '> Final note',
          ].join('\n\n')
        : 'Answer ' + i + '. ' + 'The conversation continues with details on a familiar topic. '.repeat(5),
    ...(!rich && role === 'assistant' && (mode === 'expand' || mode === 'stress')
      ? { reasoning: '## More detail\n\n' + 'Step by step through a longer explanation. '.repeat(28) }
      : {}),
  };
});
@Component({
  selector: 'bench-app',
  standalone: true,
  imports: [ChatComponent],
  template: '<chat [agent]="agent" />',
})
class Demo {
  readonly agent = mockAgent({ messages: rows, commands: ['edit'] });
  constructor() {
    const agent = this.agent;
    const edits: { id: string; text: string }[] = [];
    Object.assign(window, { edits });
    Object.assign(agent, {
      edit: async (id: string, text: string) => {
        edits.push({ id, text });
        if (opts.has('reject')) throw Error('test refusal');
        const i = rows.findIndex((x) => x.id === id);
        const next = rows.slice(0, i + 1);
        next[i] = { ...rows[i]!, id: opts.has('replace') ? 'replaced' : id, content: text };
        agent.messages.set(next);
      },
    });
  }
}
bootstrapApplication(Demo, {
  providers: [provideZonelessChangeDetection(), ɵprovideMeasuredHistory()],
}).catch(console.error);
