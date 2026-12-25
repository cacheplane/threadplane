// libs/angular/chat/threads/src/chat-overflow-menu.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { ChatConnectedOverlayDirective, type ConnectedPosition } from '@threadplane/angular/chat/overlay';
import { CHAT_OVERFLOW_MENU_STYLES } from './chat-overflow-menu.styles';
import { ɵinjectChatRootStyles as injectChatRuntime } from '@threadplane/angular/chat/shared';

/** An action menu item with an identifier, label, optional tone, and disabled state. */
export interface OverflowMenuItem {
  /** Stable id emitted via (itemSelected). */
  id: string;
  label: string;
  /** 'destructive' renders the label in red. Default 'normal'. */
  tone?: 'normal' | 'destructive';
  /** Disabled items render muted and ignore clicks/keypresses. */
  disabled?: boolean;
}

/** Displays a keyboard-navigable action menu anchored to an element or viewport coordinates. */
@Component({
  selector: 'chat-overflow-menu',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChatConnectedOverlayDirective],
  styles: [CHAT_HOST_TOKENS, CHAT_OVERFLOW_MENU_STYLES],
  template: `
    <ng-template
      chatConnectedOverlay
      [chatOverlayOrigin]="origin()"
      [chatOverlayPoint]="point()"
      [chatOverlayOpen]="open()"
      [chatOverlayPositions]="positions()"
      (chatOverlayAttached)="onAttached($event)"
      (chatOverlayDetach)="closed.emit()"
      (chatOverlayOutsideClick)="closed.emit()"
    >
      <button
        type="button"
        class="chat-overflow-menu__scrim"
        tabindex="-1"
        aria-label="Close menu"
        (click)="closed.emit()"
      ></button>
      <ul
        class="chat-overflow-menu"
        role="menu"
        [attr.aria-label]="label()"
        tabindex="-1"
        (keydown)="onMenuKeydown($event)"
      >
        @for (item of items(); track item.id) {
          <li
            role="menuitem"
            class="chat-overflow-menu__item"
            [class.chat-overflow-menu__item--destructive]="item.tone === 'destructive'"
            [class.chat-overflow-menu__item--disabled]="item.disabled"
            [attr.aria-disabled]="item.disabled ? 'true' : null"
            [attr.tabindex]="item.disabled ? -1 : 0"
            (click)="onItemClick(item)"
            (keydown.enter)="onItemClick(item)"
            (keydown.space)="$event.preventDefault(); onItemClick(item)"
          >
            {{ item.label }}
          </li>
        }
      </ul>
    </ng-template>
  `,
})
export class ChatOverflowMenuComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly open = input<boolean>(false);
  /** Accessible name of the open menu. */
  readonly label = input('Actions');
  readonly items = input<OverflowMenuItem[]>([]);
  /** Element the menu anchors against (positions just below its bottom-right corner). */
  readonly anchor = input<HTMLElement | null>(null);
  /** Alternative anchor: explicit viewport coordinates (e.g. cursor position
   *  from a right-click). Takes precedence over `anchor` when set. */
  readonly anchorPos = input<{ x: number; y: number } | null>(null);
  readonly itemSelected = output<string>();
  readonly closed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly origin = computed(() => ({
    elementRef: new ElementRef(this.anchor() ?? this.host.nativeElement),
  }));
  protected readonly point = computed(() => {
    if (this.anchorPos() || this.anchor() || !this.open()) return this.anchorPos();
    const win = this.host.nativeElement.ownerDocument.defaultView;
    return win ? { x: win.innerWidth / 2, y: win.innerHeight / 3 } : null;
  });
  protected readonly positions = computed<ConnectedPosition[]>(() => {
    const preferred = this.anchorPos() ? 'start' : this.anchor() ? 'end' : 'center';
    const alignments = [preferred, preferred === 'end' ? 'start' : 'end'] as const;
    return alignments.flatMap<ConnectedPosition>((x) => [
      { originX: x, originY: 'bottom', overlayX: x, overlayY: 'top', offsetY: 4 },
      { originX: x, originY: 'top', overlayX: x, overlayY: 'bottom', offsetY: -4 },
    ]);
  });

  protected onAttached(pane: HTMLElement): void {
    const first = pane.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled])');
    (first ?? pane.querySelector<HTMLElement>('[role="menu"]'))?.focus();
  }

  protected onItemClick(item: OverflowMenuItem): void {
    if (item.disabled) return;
    this.itemSelected.emit(item.id);
    this.closed.emit();
  }

  protected onMenuKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.anchor()?.focus();
      this.closed.emit();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const root = (e.currentTarget as HTMLElement);
      const items = Array.from(root.querySelectorAll<HTMLElement>('.chat-overflow-menu__item:not(.chat-overflow-menu__item--disabled)'));
      if (items.length === 0) return;
      if (e.key === 'Home' || e.key === 'End') {
        items.at(e.key === 'Home' ? 0 : -1)?.focus();
        return;
      }
      const current = root.ownerDocument.activeElement as HTMLElement | null;
      const idx = current ? items.indexOf(current) : -1;
      const next = e.key === 'ArrowDown'
        ? Math.min((idx < 0 ? 0 : idx + 1), items.length - 1)
        : Math.max(idx - 1, 0);
      items[next]?.focus();
    }
  }
}
