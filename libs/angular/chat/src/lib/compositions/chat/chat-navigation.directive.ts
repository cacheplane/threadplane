import { afterNextRender, DestroyRef, Directive, inject, Injector } from '@angular/core';
import { ChatComponent } from './chat.component';

/** Experimental navigation for either built-in transcript renderer. */
@Directive({ selector: 'chat[chatNavigation]', exportAs: 'chatNavigation' })
export class ChatNavigationDirective {
  private readonly chat = inject(ChatComponent);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private navigation = 0;

  /**
   * Experimental. Reveal a loaded message in the built-in transcript.
   * Keeps focus unless requested. A newer navigation or session wins.
   * Missing IDs and tool results without their own row return 'not-found'.
   */
  async scrollToMessage(id: string, options?: { focus?: boolean }):
    Promise<'scrolled' | 'not-found' | 'superseded' | 'unavailable'> {
    const request = ++this.navigation;
    const { scroll, version } = this.chat.ɵnavigation();
    if (!scroll?.clientHeight || this.destroyRef.destroyed) return 'unavailable';
    const agent = this.chat.agent();
    const thread = agent.threadId();
    const epoch = agent.sessionEpoch();
    // Let Angular reconcile a newly loaded page before looking up the ID.
    await new Promise<void>(resolve => {
      const unregister = this.destroyRef.onDestroy(resolve);
      afterNextRender(() => { unregister(); resolve(); }, { injector: this.injector });
    });
    if (request !== this.navigation || this.destroyRef.destroyed || agent !== this.chat.agent() ||
        thread !== agent.threadId() || epoch !== agent.sessionEpoch()) return 'superseded';
    const current = this.chat.ɵnavigation();
    if (version !== current.version || current.scroll !== scroll) return 'superseded';
    if (!scroll.clientHeight) return 'unavailable';
    const row = current.rowFor(id);
    if (!row) return 'not-found';
    // Center a search hit, keeping the beginning of an oversized row visible.
    // Only the conversation should move, even when nested in a scrolling page.
    const rect = row.getBoundingClientRect();
    scroll.scrollTop += rect.top - scroll.getBoundingClientRect().top -
      Math.max(0, (scroll.clientHeight - rect.height) / 2);
    current.moved(scroll);
    if (options?.focus) {
      const target = row.localName === 'chat-message-editor' ? row.querySelector('textarea') ?? row : row;
      if (target === row) row.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    return 'scrolled';
  }
}
