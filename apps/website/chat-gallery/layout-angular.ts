import {
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  provideZonelessChangeDetection,
  signal,
  viewChild,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { injectAgent } from '@threadplane/angular';
import { provideFakeAgent } from '@threadplane/angular/testing';
import {
  ChatComponent,
  ChatHistorySearchPaletteComponent,
  ChatPopupComponent,
  ChatSidebarComponent,
} from '@threadplane/angular/chat';
import {
  ChatSidenavComponent,
  ChatSidenavScrimComponent,
  type ChatSidenavMode,
} from '@threadplane/angular/chat/threads';
import {
  type LayoutMode,
  mountItinerary,
  trips,
  tripSession,
} from './layout-data';

@Directive({ selector: '[layoutItinerary]' })
class Itinerary {
  constructor() {
    mountItinerary(
      inject(ElementRef<HTMLElement>).nativeElement,
      inject(TripState).active()
    );
  }
}

class TripState {
  readonly active = signal<string | null>(trips[0].id);
  readonly rows = signal([...trips]);

  constructor(readonly initial: LayoutMode, readonly variant?: string) {}

  add(id: string) {
    this.rows.update((rows) => [
      { id, title: `Trip ${rows.length + 1}` },
      ...rows,
    ]);
    this.active.set(id);
  }
}

@Component({
  selector: 'layout-preview',
  imports: [
    Itinerary,
    ChatComponent,
    ChatPopupComponent,
    ChatSidebarComponent,
    ChatSidenavComponent,
    ChatSidenavScrimComponent,
    ChatHistorySearchPaletteComponent,
  ],
  host: { '(window:resize)': 'resize()' },
  templateUrl: './layout-angular.html',
  styles: `
    .layout-conversation[data-mode='expanded'] {
      padding-left: var(--tplane-chat-sidenav-width-expanded, 280px);
    }
    .layout-conversation[data-mode='collapsed'] {
      padding-left: var(--tplane-chat-sidenav-width-collapsed, 56px);
    }
  `,
})
class LayoutPreview {
  readonly agent = injectAgent();
  readonly state = inject(TripState);
  readonly chat = viewChild(ChatComponent);
  readonly layout = signal(this.state.initial);
  readonly variant = signal(this.state.variant);
  readonly recent = computed(() =>
    this.variant() === 'archive'
      ? this.state.rows().filter((row) => row.id !== 'coast')
      : this.state.rows()
  );
  readonly archive = computed(() =>
    this.variant() === 'archive'
      ? this.state.rows().filter((row) => row.id === 'coast')
      : null
  );
  readonly narrow = signal(window.innerWidth <= 640);
  readonly panelOpen = signal(
    this.state.variant
      ? this.state.variant !== 'action'
      : this.state.initial === 'sidebar' && !this.narrow()
  );
  readonly drawerOpen = signal(!!this.state.variant && this.narrow());
  readonly desktopMode = signal<ChatSidenavMode>('expanded');
  readonly rail = computed(() =>
    this.narrow() ? 'drawer' : this.desktopMode()
  );
  readonly searching = signal(false);
  readonly query = signal('');
  readonly results = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.state
      .rows()
      .filter((row) => row.title.toLowerCase().includes(term));
  });
  readonly title = computed(
    () =>
      this.state.rows().find((row) => row.id === this.state.active())?.title ??
      'New chat'
  );

  resize() {
    this.narrow.set(window.innerWidth <= 640);
    if (!this.narrow()) this.drawerOpen.set(false);
  }

  select(id: string | null) {
    this.drawerOpen.set(false);
    this.searching.set(false);
    if (id !== this.state.active() || !id) this.chat()?.clearDraft();
    this.state.active.set(id);
  }

  show(mode: LayoutMode, variant?: string) {
    this.layout.set(mode);
    this.variant.set(variant);
    this.panelOpen.set(variant !== 'action');
    this.drawerOpen.set(!!variant && this.narrow());
    if (variant) this.desktopMode.set('expanded');
    this.searching.set(false);
  }
}

export async function mount(
  host: HTMLElement,
  initial: LayoutMode,
  variant?: string
) {
  const state = new TripState(initial, variant);
  const app = await createApplication({
    providers: [
      provideZonelessChangeDetection(),
      { provide: TripState, useValue: state },
      provideFakeAgent({
        threadId: state.active,
        onThreadId: (id) => state.add(id),
        // The fake restores known threads and uses this seed on the first visit.
        get session() {
          return tripSession(state.active());
        },
      }),
    ],
  });
  const preview = app.bootstrap(LayoutPreview, host).instance;
  return (mode: LayoutMode, nextVariant?: string) =>
    preview.show(mode, nextVariant);
}
