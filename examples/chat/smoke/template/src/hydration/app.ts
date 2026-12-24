import { Component, provideZonelessChangeDetection } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { a2uiRenderer } from '@threadplane/angular/chat/a2ui';
import { provideFakeAgent } from '@threadplane/angular/testing';

export const providers = [
  provideZonelessChangeDetection(),
  provideClientHydration(),
  provideRouter([]),
];

function form(guest: string) {
  const value = { '@path': '/guest' };
  return '---a2ui_JSON---\n' + JSON.stringify({
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      dataModel: { guest },
      components: [
        { id: 'root', component: 'Column', children: ['name', 'save'] },
        { id: 'name', component: 'TextField', label: 'Guest', value },
        { id: 'save', component: 'Button', child: 'label',
          action: { event: { name: 'saveGuest', context: { guest: value } } } },
        { id: 'label', component: 'Text', text: 'Save guest' },
      ],
    },
  });
}

@Component({
  selector: 'booking-chat',
  imports: [ChatComponent],
  providers: [provideFakeAgent({
    session: {
      messages: [{ id: 'restored', role: 'assistant', content: form('Grace') }],
      async onSubmit(input, fake) {
        const text = typeof input === 'string' ? input : input.message;
        const frame = JSON.parse(String(text));
        if (frame.version !== '1.0' || frame.action.name !== 'saveGuest') throw Error('Unexpected action');
        const next = form(frame.action.context.guest);
        const stream = fake.stream();
        stream.append(next.slice(0, -1));
        await new Promise(resolve => setTimeout(resolve, 50));
        stream.append(next.slice(-1));
        stream.complete('success');
        return 'success' as const;
      },
    },
  })],
  template: '<chat [agent]="agent" [a2ui]="renderer" />',
})
class BookingChat {
  readonly agent = injectAgent();
  readonly renderer = a2uiRenderer();
}

@Component({
  selector: 'app-root',
  imports: [ChatComponent, BookingChat],
  providers: [provideFakeAgent({ tokens: ['Hydrated reply'] })],
  template: `
    <chat id="empty" [agent]="agent" />
    <booking-chat />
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
