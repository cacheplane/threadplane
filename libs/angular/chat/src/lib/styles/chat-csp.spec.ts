// libs/angular/chat/src/lib/styles/chat-csp.spec.ts
//
// What chat adds to a page whose Content Security Policy allows only styles
// with a nonce: `style-src 'self' 'nonce-...'`. The policy blocks a <style>
// element without the nonce, and every style attribute written as text. It
// allows a style set through a property, such as Angular's [style.x].
import { NgComponentOutlet } from '@angular/common';
import { CSP_NONCE, Component, Injector, input, runInInjectionContext, signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createA2uiRuntime } from '@threadplane/a2ui/v1';
import { basicCatalogId } from '@threadplane/a2ui';
import { A2uiV1SurfaceComponent } from '../../../../a2ui/src/native-surface.component';
import { a2uiRenderer } from '../../../a2ui/public-api';
import { ChatDebugComponent } from '../../../debug/public-api';
import { ChatAnswerUiPartComponent } from '../../../answer-ui/src/part.component';
import {
  ChatConnectedOverlayDirective,
  ChatOverlayOriginDirective,
} from '../../../overlay/src/connected-overlay.directive';
import { ChatWelcomeComponent } from '../../public-api';
import { ɵCHAT_ROOT_STYLES } from '../../../shared/public-api';
import { mockAgent } from '../testing/mock-agent';

const ELEMENTS = [
  'tplane-chat-root-tokens',
  'chat-overlay-structure',
  'tplane-chat-debug-root-styles',
];

beforeEach(() => {
  ELEMENTS.forEach((id) => document.getElementById(id)?.remove());
  document.querySelector('.chat-overlay-container')?.remove();
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

@Component({
  selector: 'chat-test-overlay',
  imports: [ChatConnectedOverlayDirective, ChatOverlayOriginDirective],
  template: `
    <button chatOverlayOrigin #o="chatOverlayOrigin">menu</button>
    <ng-template chatConnectedOverlay [chatOverlayOrigin]="o" [chatOverlayOpen]="open()">items</ng-template>
  `,
})
class OverlayHostComponent {
  readonly open = signal(true);
}

@Component({ selector: 'chat-test-renderer', template: 'block' })
class RendererComponent {
  readonly part = input<unknown>();
  readonly message = input<unknown>();
  readonly options = input<unknown>();
  readonly labels = input<unknown>();
}

@Component({
  selector: 'chat-test-outlet',
  imports: [NgComponentOutlet],
  template: `<ng-container *ngComponentOutlet="part; inputs: inputs()" />`,
})
class PartOutletComponent {
  readonly part = ChatAnswerUiPartComponent;
  readonly inputs = input<Record<string, unknown>>();
}

function mount<T>(type: Type<T>, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture;
}

async function mountStyled() {
  mount(ChatWelcomeComponent);
  mount(OverlayHostComponent);
  const debug = mount(ChatDebugComponent, { agent: mockAgent() });
  debug.componentInstance.setOpen(true);
  debug.detectChanges();
  // The panel arrives in its own chunk.
  await debug.whenStable();
}

describe('the style elements chat adds itself', () => {
  const nonces = () =>
    ELEMENTS.map((id) => document.getElementById(id)?.getAttribute('nonce'));

  it('carry the nonce the application gives Angular', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: CSP_NONCE, useValue: 'r4nd0m' }] });
    await mountStyled();
    expect(nonces()).toEqual(['r4nd0m', 'r4nd0m', 'r4nd0m']);
  });

  it('carry none when the application has none', async () => {
    await mountStyled();
    expect(nonces()).toEqual([null, null, null]);
  });

  it('are still added where there is no application document', () => {
    // An injector without a platform. It has no nonce to give either.
    const { factory } = (ɵCHAT_ROOT_STYLES as unknown as { ɵprov: { factory: () => true } }).ɵprov;
    runInInjectionContext(Injector.create({ providers: [] }), factory);
    expect(document.getElementById(ELEMENTS[0])).not.toBeNull();
  });
});

describe('the hosts that take no box of their own', () => {
  it.each<[string, () => HTMLElement]>([
    [
      'the A2UI message host',
      () =>
        mount(a2uiRenderer().component, {
          source: '',
          streaming: true,
          handlers: {},
          messageIndex: 0,
          submitAction: vi.fn(),
          emitEvent: vi.fn(),
        }).nativeElement,
    ],
    [
      'the interactive block host',
      () =>
        // Chat creates it with an outlet, so the element has its own name.
        mount(PartOutletComponent, { inputs: {
          part: { type: 'answer-ui', key: '0:0', index: 0, phase: 'complete', source: '' },
          message: { id: 'a', role: 'assistant', content: '' },
          renderer: { component: RendererComponent, accepts: () => true },
          labels: { incomplete: '', unavailable: '', retry: '' },
          ran: new Map(),
        } }).nativeElement.querySelector('chat-answer-ui-part'),
    ],
    [
      'the host of one A2UI component',
      () => {
        const runtime = createA2uiRuntime({});
        runtime.apply({
          version: '1.0',
          createSurface: {
            surfaceId: 's',
            catalogId: basicCatalogId,
            components: [{ id: 'root', component: 'Text', text: 'Hello' }],
          },
        });
        const surface = mount(A2uiV1SurfaceComponent, { runtime, surfaceId: 's' });
        return surface.nativeElement.querySelector('a2ui-v1-node');
      },
    ],
  ])('%s is styled without a style attribute', (_, render) => {
    const attributes = vi.spyOn(Element.prototype, 'setAttribute');
    const host = render();
    document.body.append(host);
    expect(getComputedStyle(host).display).toBe('contents');
    host.remove();
    expect(attributes.mock.calls.filter(([name]) => name === 'style')).toEqual([]);
  });
});
