// libs/angular/chat/src/lib/primitives/chat-history-search-palette/chat-history-search-palette.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  inject,
  input,
  model,
  output,
  computed,
  linkedSignal,
  afterRenderEffect,
  untracked,
  viewChild,
} from '@angular/core';
import { installFixedChatViewport } from '../../compositions/shared/fixed-viewport';
import {
  ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS,
  ɵCHAT_ROOT_STYLES as CHAT_ROOT_STYLES,
} from '@threadplane/angular/chat/shared';
import { CHAT_HISTORY_SEARCH_PALETTE_STYLES } from '../../styles/chat-history-search-palette.styles';

/** A conversation search result with an identifier, title, and optional secondary text. */
export interface ThreadMatch {
  id: string;
  title: string;
  /** Optional secondary line, rendered muted under the title. */
  subtitle?: string;
  /** Short date or relative time formatted by the host. */
  dateLabel?: string;
  /** Use an archive icon for this conversation. */
  archived?: boolean;
}

// Treat the query as literal text and preserve the title’s original casing.
function titleParts(title: string, query: string) {
  const term = query.trim();
  if (!term) return [title];
  const literal = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  return title.split(new RegExp('(' + literal + ')', 'iu'));
}

function searchStatus(query: string, count: number, loading: boolean) {
  if (loading) return 'Loading results…';
  if (!query.trim()) return count ? 'Recent conversations' : 'Type a conversation title.';
  return count ? count + (count === 1 ? ' match' : ' matches') : 'No conversations match.';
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
        (cancel)="onCancel($event)"
        (compositionstart)="composing = true"
        (compositionend)="composing = false"
        (keyup.escape)="escapeHeld = false"
        (keydown)="onDialogKeydown($event)"
        [attr.aria-label]="label()"
        [attr.aria-describedby]="description() ? listId + '-description' : null"
      >
        <div class="chat-history-search-palette__panel">
          <div class="chat-history-search-palette__input-row">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.1"/><path d="m16 16 5 5"/></svg>
            <input
              #field
              autofocus
              autocomplete="off"
              aria-autocomplete="list"
              [attr.aria-label]="label()"
              class="chat-history-search-palette__input"
              type="text"
              role="combobox"
              aria-expanded="true"
              [attr.aria-controls]="listId"
              [attr.aria-activedescendant]="activeRowId()"
              [placeholder]="placeholder()"
              [value]="query()"
              (input)="onInput($event)"
              (keydown)="onInputKeydown($event)"
            />
            @if (query()) {
              <button type="button" aria-label="Clear search" (click)="clear(field)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m-6 0 6-6"/></svg>
              </button>
            }
            <button type="button" class="chat-history-search-palette__close" [attr.aria-label]="closeLabel()" (click)="closed.emit()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
            </button>
          </div>
          @if (description()) {
            <p class="chat-history-search-palette__description" [id]="listId + '-description'">{{ description() }}</p>
          }
          <div role="status" class="chat-history-search-palette__status"
            [class.chat-history-search-palette__hint]="!loading() && !results().length && !query().trim()"
            [class.chat-history-search-palette__empty]="!loading() && !results().length && !!query().trim()">{{ status() }}</div>
          @if (loading() && !results().length) {
            <div class="chat-history-search-palette__skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
          } @else if (!loading() && !results().length && query().trim()) {
            <div class="chat-history-search-palette__reset">
              Try another title or a shorter phrase.
              <button type="button" (click)="clear(field)">Clear query</button>
            </div>
          }
          <ul class="chat-history-search-palette__list" role="listbox" aria-label="Conversations"
              [id]="listId" [attr.aria-busy]="loading() || null">
            @for (row of rows(); let i = $index; track row.id) {
              <li class="chat-history-search-palette__row" role="option" tabindex="-1"
                [id]="rowId(i)" [attr.aria-disabled]="loading() || null"
                [attr.aria-selected]="i === activeIndex()"
                (mousedown)="$event.preventDefault()"
                (pointermove)="onPointer($event, row.id)"
                (click)="select(row.id)" (keydown.enter)="select(row.id)" (keydown.space)="select(row.id)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="row.archived ? 'M3 4h18v4H3zM5 8v12h14V8M10 12h4' : 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z'"/></svg>
                <span class="chat-history-search-palette__text">
                  <span class="chat-history-search-palette__row-title">@for (part of row.parts; track $index) {@if ($odd) {<mark>{{ part }}</mark>} @else {<ng-container>{{ part }}</ng-container>}}</span>
                  @if (row.subtitle) {
                    <span class="chat-history-search-palette__row-subtitle">{{ row.subtitle }}</span>
                  }
                </span>
                @if (row.dateLabel) { <span class="chat-history-search-palette__date">{{ row.dateLabel }}</span> }
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 5v10H4m5-5-5 5 5 5"/></svg>
              </li>
            }
          </ul>
          <div class="chat-history-search-palette__footer" aria-hidden="true">
            <kbd>↑</kbd><kbd>↓</kbd><span>Move</span><kbd>↵</kbd><span>Open</span><kbd>Esc</kbd>Close
          </div>
        </div>
      </dialog>
    }
  `,
})
export class ChatHistorySearchPaletteComponent {
  readonly open = model<boolean>(false);
  readonly query = model<string>('');
  readonly results = input<ThreadMatch[]>([]);
  readonly loading = input<boolean>(false);
  readonly placeholder = input<string>('Search conversations');
  readonly label = input('Search conversations');
  readonly closeLabel = input('Close');
  readonly description = input<string>();

  readonly threadSelected = output<string>();
  readonly closed = output<void>();

  protected readonly rows = computed(() => this.results().map(row => ({
    ...row, parts: titleParts(row.title, this.query()),
  })));
  protected readonly status = computed(() =>
    searchStatus(this.query(), this.results().length, this.loading()));

  // Preserve the selected conversation when a refresh reorders its row.
  private readonly activeId = linkedSignal({
    source: () => ({ query: this.query(), results: this.results(), open: this.open() }),
    computation: (source, previous): string | undefined => {
      const id = previous?.value;
      if (source.open && previous?.source.open && previous.source.query === source.query &&
          typeof id === 'string' && source.results.some(row => row.id === id)) return id;
      return source.results[0]?.id;
    },
  });

  protected readonly activeIndex = computed(() => this.loading() ? -1 :
    this.results().findIndex(row => row.id === this.activeId()));
  protected readonly listId = `chat-history-search-palette__results-${++paletteInstanceCounter}`;

  protected composing = false;
  protected escapeHeld = false;
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    // A standalone search dialog needs the theme, without the agent development host.
    inject(CHAT_ROOT_STYLES);
    installFixedChatViewport();
    effect((onCleanup) => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      this.activeId.set(untracked(this.results)[0]?.id);
      this.composing = false;
      this.escapeHeld = false;
      if (!dialog.showModal) return;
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
    afterRenderEffect(() => {
      const index = this.activeIndex();
      if (index >= 0) {
        this.dialog()?.nativeElement.querySelectorAll('[role="option"]')[index]?.scrollIntoView?.({ block: 'nearest' });
      }
    });
  }

  protected rowId(index: number): string {
    return `${this.listId}__row-${index}`;
  }

  protected activeRowId(): string | null {
    return this.activeIndex() >= 0 ? this.rowId(this.activeIndex()) : null;
  }

  protected onInput(e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.query.set(value);
  }

  protected onInputKeydown(e: KeyboardEvent): void {
    if (this.composing || e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || this.loading()) return;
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
      if (row && !e.repeat) this.select(row.id);
      return;
    }
  }

  private moveTo(index: number): void {
    this.activeId.set(this.results()[index]?.id);
  }

  protected onPointer(event: PointerEvent, id: string): void {
    if (!this.loading() && event.pointerType === 'mouse' && (event.movementX || event.movementY)) this.activeId.set(id);
  }

  protected clear(field: HTMLInputElement): void {
    this.query.set('');
    field.focus();
  }

  protected select(id: string): void {
    if (!this.loading() && this.results().some(row => row.id === id)) this.threadSelected.emit(id);
  }

  protected onCancel(event: Event): void {
    event.preventDefault();
    if (!this.composing && !this.escapeHeld) this.closed.emit();
  }

  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab' && !event.defaultPrevented && !event.isComposing) {
      const controls = this.dialog()?.nativeElement.querySelectorAll<HTMLElement>('input, button');
      if (controls?.length && event.target === controls[event.shiftKey ? 0 : controls.length - 1]) {
        event.preventDefault();
        controls[event.shiftKey ? controls.length - 1 : 0].focus();
      }
      return;
    }
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.escapeHeld = true;
    if (event.defaultPrevented || this.composing || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) this.closed.emit();
  }
}
