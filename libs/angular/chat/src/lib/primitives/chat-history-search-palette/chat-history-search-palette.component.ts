// libs/angular/chat/src/lib/primitives/chat-history-search-palette/chat-history-search-palette.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { installFixedChatViewport } from '../../compositions/shared/fixed-viewport';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_HISTORY_SEARCH_PALETTE_STYLES } from '../../styles/chat-history-search-palette.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** A conversation search result with an identifier, title, and optional secondary text. */
export interface ThreadMatch {
  id: string;
  title: string;
  /** Optional secondary line, rendered muted under the title. */
  subtitle?: string;
}

let paletteInstanceCounter = 0;

/** Displays a conversation search dialog with a bound query, supplied results, and keyboard selection. */
@Component({
  selector: 'chat-history-search-palette',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_HISTORY_SEARCH_PALETTE_STYLES],
  template: `
    @if (open()) {
      <dialog
        #dialog
        class="chat-history-search-palette chat-history-search-palette__scrim"
        role="dialog"
        aria-modal="true"
        (click)="$event.target === dialog && closed.emit()"
        (cancel)="$event.preventDefault(); closed.emit()"
        (keydown)="onDialogKeydown($event)"
        aria-label="Search conversations"
      >
        <div class="chat-history-search-palette__panel">
          <div class="chat-history-search-palette__input-row">
            <svg class="chat-history-search-palette__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/>
              <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              autofocus
              aria-label="Search conversations"
              class="chat-history-search-palette__input"
              type="text"
              role="combobox"
              [attr.aria-expanded]="results().length > 0"
              [attr.aria-controls]="results().length ? listId : null"
              [attr.aria-activedescendant]="activeRowId()"
              [placeholder]="placeholder()"
              [value]="query()"
              (input)="onInput($event)"
              (keydown)="onInputKeydown($event)"
            />
            <button
              type="button"
              class="chat-history-search-palette__close"
              aria-label="Close"
              (click)="closed.emit()"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>

          @if (loading() && results().length === 0) {
            <div class="chat-history-search-palette__skeleton" aria-hidden="true">
              <div class="chat-history-search-palette__skeleton-row"></div>
              <div class="chat-history-search-palette__skeleton-row"></div>
              <div class="chat-history-search-palette__skeleton-row"></div>
            </div>
          } @else if (results().length === 0 && query().length === 0) {
            <div class="chat-history-search-palette__hint">Type to search your conversations.</div>
          } @else if (results().length === 0) {
            <div class="chat-history-search-palette__empty">No conversations match.</div>
          } @else {
            <ul class="chat-history-search-palette__list" role="listbox" aria-label="Conversations" [id]="listId">
              @for (row of results(); let i = $index; track row.id) {
                <li
                  class="chat-history-search-palette__row"
                  role="option"
                  tabindex="-1"
                  [id]="rowId(i)"
                  [attr.aria-selected]="i === activeIndex() ? 'true' : 'false'"
                  (click)="onRowClick(row.id)"
                  (keydown.enter)="onRowClick(row.id)"
                  (keydown.space)="onRowClick(row.id)"
                >
                  <span class="chat-history-search-palette__row-title">{{ row.title }}</span>
                  @if (row.subtitle) {
                    <span class="chat-history-search-palette__row-subtitle">{{ row.subtitle }}</span>
                  }
                </li>
              }
            </ul>
          }
        </div>
      </dialog>
    }
  `,
})
export class ChatHistorySearchPaletteComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly open = model<boolean>(false);
  readonly query = model<string>('');
  readonly results = input<ThreadMatch[]>([]);
  readonly loading = input<boolean>(false);
  readonly placeholder = input<string>('Search conversations');

  readonly threadSelected = output<string>();
  readonly closed = output<void>();

  protected readonly activeIndex = signal<number>(0);
  protected readonly listId = `chat-history-search-palette__results-${++paletteInstanceCounter}`;

  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    installFixedChatViewport();
    effect((onCleanup) => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog?.showModal) return;
      this.activeIndex.set(0);
      const opener = dialog.ownerDocument.activeElement;
      dialog.showModal();
      onCleanup(() => {
        dialog.close();
        // Angular can detach the view before native close restores focus.
        if (opener instanceof HTMLElement && dialog.ownerDocument.activeElement === dialog.ownerDocument.body) {
          opener.focus();
        }
      });
    });
    effect(() => {
      const max = this.results().length - 1;
      if (max >= 0 && this.activeIndex() > max) {
        this.activeIndex.set(max);
      }
    });
  }

  protected rowId(index: number): string {
    return `${this.listId}__row-${index}`;
  }

  protected activeRowId(): string | null {
    return this.results().length > 0 ? this.rowId(this.activeIndex()) : null;
  }

  protected onInput(e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.query.set(value);
  }

  protected onInputKeydown(e: KeyboardEvent): void {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const max = this.results().length - 1;
      if (max < 0) return;
      this.moveTo(Math.min(this.activeIndex() + 1, max));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.moveTo(Math.max(this.activeIndex() - 1, 0));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const rows = this.results();
      const row = rows[this.activeIndex()];
      if (row) this.threadSelected.emit(row.id);
      return;
    }
  }

  private moveTo(index: number): void {
    this.activeIndex.set(index);
    this.dialog()?.nativeElement.querySelectorAll('[role="option"]')[index]?.scrollIntoView?.({ block: 'nearest' });
  }

  protected onRowClick(id: string): void {
    this.threadSelected.emit(id);
  }

  protected onDialogKeydown(event: KeyboardEvent): void {
    // Keep Tab inside the two controls even when the browser would focus its address bar.
    if (event.key === 'Tab' && !event.defaultPrevented && !event.isComposing) {
      const controls = this.dialog()?.nativeElement.querySelectorAll<HTMLElement>('input, button');
      if (controls?.length === 2 && event.target === controls[event.shiftKey ? 0 : 1]) {
        event.preventDefault();
        controls[event.shiftKey ? 1 : 0].focus();
      }
      return;
    }
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    this.closed.emit();
  }
}
