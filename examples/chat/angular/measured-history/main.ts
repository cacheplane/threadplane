import { Component, provideZonelessChangeDetection, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ChatComponent, mockAgent, ɵChatNavigation, ɵprovideMeasuredHistory } from '@threadplane/angular/chat';
const opts = new URLSearchParams(location.search);
const mode = opts.get('case');
const rich = mode === 'markdown';
const rows = Array.from(
  { length: mode === 'stress' ? 480 : mode === 'mutations' || mode === 'commands' ? 241 : 240 },
  (_, i) => {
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
      ...(!rich && role === 'assistant' && (mode === 'expand' || mode === 'stress' || mode === 'mutations')
        ? { reasoning: '## More detail\n\n' + 'Step by step through a longer explanation. '.repeat(28) }
        : {}),
    };
  }
);
@Component({
  selector: 'bench-app',
  standalone: true,
  imports: [ChatComponent, ɵChatNavigation],
  template: '@if (shown()) { <chat chatNavigation [agent]="agent" /> }',
})
class Demo {
  readonly chat = viewChild.required(ChatComponent);
  readonly navigation = viewChild.required(ɵChatNavigation);
  readonly shown = signal(true);
  readonly agent = mockAgent({
    messages: mode === 'tools' ? rows.map((m, i) => (i === 1 ? { ...m, role: 'tool' as const } : m)) : rows,
    commands: ['edit'],
    threadId: 'first',
    ...(mode === 'commands'
      ? {
          versions: { m121: { index: 0, count: 2 } },
          onSelectVersion(fake) {
            fake.set({
              branch: 'alternate',
              messages: rows.map((m, i) => {
                if (i === 121) return { ...m, id: 'v2', content: 'New prompt' };
                if (i === 122) return { ...m, content: 'Alternate reply' };
                return m;
              }),
            });
            fake.setVersions({ v2: { index: 1, count: 2 } });
          },
          onRegenerate(fake) {
            fake.set({
              messages: [
                ...rows.slice(0, 240),
                { role: 'assistant', id: 'regenerated', content: 'Fresh response' },
              ],
            });
          },
        }
      : {}),
  });
  constructor() {
    const agent = this.agent;
    const edits: { id: string; text: string }[] = [];
    Object.assign(window, {
      jumpTo: (id: string, focus?: boolean) => this.navigation().scrollToMessage(id, { focus }),
      latest: () => this.chat().scrollToBottom(),
      edits,
      message: (index: number) => agent.messages()[index],
      mutate: (name: string) => {
        const current = agent.messages();
        switch (name) {
          case 'prepend':
            return agent.messages.set([
              ...rows.slice(0, 40).map((r, i) => ({ ...r, id: 'older' + i })),
              ...current,
            ]);
          case 'delete-earlier':
            return agent.messages.set(current.slice(20));
          case 'delete-anchor':
            return agent.messages.set(current.filter((m) => m.id !== 'm120'));
          case 'branch':
            return agent.messages.set(
              current.map((m, i) => (i < 160 ? m : { ...m, id: 'other' + i, content: 'Other branch ' + i }))
            );
          case 'regenerate':
            return agent.messages.set([
              ...current.slice(0, -1),
              { ...current[current.length - 1], content: 'Regenerated' },
            ]);
          case 'switch':
            agent.switchThread('second');
            return agent.messages.set(rows.map((m) => ({ ...m, content: 'New thread ' + m.content })));
          case 'hide':
            return this.shown.set(false);
          case 'show':
            return this.shown.set(true);
          default:
            throw Error('Unknown mutation ' + name);
        }
      },
    });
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
  providers: [provideZonelessChangeDetection(), ...(opts.has('full') ? [] : [ɵprovideMeasuredHistory()])],
}).catch(console.error);
