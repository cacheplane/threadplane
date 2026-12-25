import {
  Component,
  ChangeDetectionStrategy,
  computed,
  effect,
  ElementRef,
  HostListener,
  afterNextRender,
  afterRenderEffect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ɵinjectChatRootStyles as injectChatRootStyles } from '@threadplane/angular/chat/shared';
import { CHAT_DEBUG_TOKENS } from './chat-debug-tokens';
import type { DebugAgent, DebugAgentWithHistory, DockPosition } from './debug-agent';
// The package boundary lets Angular emit a dynamic import for the panel.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { ChatDebugPanelComponent } from '@threadplane/angular/chat/debug/inspectors';
import { createPersistence } from './persistence';

export type { DockPosition } from './debug-agent';

/** Provides a dockable agent state and checkpoint inspector with persisted panel preferences. */
@Component({
  selector: 'chat-debug',
  standalone: true,
  imports: [ChatDebugPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_DEBUG_TOKENS,
    `
      :host {
        display: contents;
      }

      /* ── Status pill launcher ─────────────────────────────────────── */
      .launcher {
        position: fixed;
        top: 20px;
        right: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: var(--tplane-chat-debug-radius-pill);
        background: var(--tplane-chat-debug-bg);
        border: 1px solid var(--tplane-chat-debug-border);
        color: var(--tplane-chat-debug-text);
        cursor: pointer;
        z-index: var(--tplane-chat-z-debug-pill, 990);
        box-shadow: var(--tplane-chat-debug-shadow-pill);
        transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), border-color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
        padding: 0;
      }
      .load-error, .launcher.loading {
        position: fixed;
        top: 20px;
        right: 20px;
        z-index: var(--tplane-chat-z-debug-pill, 990);
        background: var(--tplane-chat-debug-bg);
        color: var(--tplane-chat-debug-text);
        padding: 12px;
        width: auto;
      }
      .launcher:hover {
        background: var(--tplane-chat-debug-surface);
        border-color: var(--tplane-chat-debug-border-strong);
      }
      .launcher:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
      @media (pointer: coarse) {
        .launcher:not(.loading) { width: 44px; height: 44px; }
      }
      .launcher__dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--tplane-chat-debug-success);
        box-shadow: 0 0 8px
          color-mix(in srgb, var(--tplane-chat-debug-success) 60%, transparent);
      }
      .launcher__dot--streaming {
        background: var(--tplane-chat-debug-accent);
        box-shadow: 0 0 8px
          color-mix(in srgb, var(--tplane-chat-debug-accent) 70%, transparent);
        animation: chat-debug-pill-pulse 1.2s ease-in-out infinite;
      }
      @media (prefers-reduced-motion: reduce) {
        .launcher__dot--streaming { animation: none; }
      }
      @keyframes chat-debug-pill-pulse {
        0%,
        100% {
          opacity: 1;
          transform: scale(1);
        }
        50% {
          opacity: 0.6;
          transform: scale(0.85);
        }
      }

    `,
  ],
  template: `
    @if (!open() && launcher() === 'floating') {
    <button
      #launchButton
      type="button"
      class="launcher"
      title="Open chat devtools"
      aria-label="Open chat devtools"
      [disabled]="!agent()"
      (click)="launch()"
    >
      <span
        class="launcher__dot"
        [class.launcher__dot--streaming]="isStreaming()"
        aria-hidden="true"
      ></span>
    </button>
    } @else if (open() && agent(); as currentAgent) {
      @defer (on immediate) {
        <chat-debug-panel
          #panelHost
          [agent]="currentAgent"
          [dockState]="dockState()"
          [(activeTabId)]="activeTabId"
          [(width)]="width"
          [(height)]="height"
          (dockRequested)="setDock($event)"
          (closed)="setOpen(false)"
          (replayRequested)="replayRequested.emit($event)"
          (forkRequested)="forkRequested.emit($event)"
        />
      } @loading (after 150ms) {
        <button class="launcher loading" type="button" aria-label="Cancel loading Devtools" (click)="setOpen(false)">
          <span role="status">Loading…</span>
        </button>
      } @error {
        <div class="load-error" role="status">
          Devtools could not load. Reload the page to try again.
          <button type="button" (click)="setOpen(false)">Close</button>
        </div>
      }
    }
  `,
})
export class ChatDebugComponent {
  protected readonly chatRuntime = injectChatRootStyles();
  readonly agent = input<DebugAgent | DebugAgentWithHistory | null>(null);
  readonly dock = input<DockPosition>('right');
  readonly defaultOpen = input<boolean>(false);
  /** Disable when the surrounding layout reserves room for the panel. */
  readonly closeOnOutsideClick = input(true);
  readonly launcher = input<'floating' | 'none'>('floating');
  /** Prefix for local panel preferences. Use an empty string to disable persistence. */
  readonly storageKey = input<string>('chat-debug');

  readonly replayRequested = output<string>();
  readonly forkRequested = output<string>();
  readonly openChange = output<boolean>();
  readonly dockChange = output<DockPosition>();

  protected readonly open = signal<boolean>(false);
  protected readonly dockState = signal<DockPosition>('right');
  /** Set to `true` the first time the user explicitly clicks a dock button.
   *  Auto-dock detection becomes a no-op after this flips. Not persisted —
   *  fresh session = fresh chance for the smart default. */
  private readonly userDockOverride = signal<boolean>(false);
  protected readonly activeTabId = signal<string>('timeline');
  private readonly hydrated = signal(false);

  /** Reads `agent.status()` reactively for the launcher dot. */
  protected readonly isStreaming = computed(() => {
    const status = this.agent()?.status?.();
    return status === 'running';
  });

  private readonly hostEl: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly launchButton = viewChild<ElementRef<HTMLButtonElement>>('launchButton');
  private readonly panelHost = viewChild<unknown, ElementRef<HTMLElement>>('panelHost', { read: ElementRef });
  private focusPanel = false;
  private restoreFocus = false;
  protected readonly width = signal<number | undefined>(undefined);
  protected readonly height = signal<number | undefined>(undefined);

  constructor() {
    // Only transfer focus for a deliberate launch, never on preference restore.
    afterRenderEffect(() => {
      const panel = this.panelHost()?.nativeElement;
      const launcher = this.launchButton()?.nativeElement;
      const host = this.hostEl.nativeElement;
      const doc = host.ownerDocument;
      const stillHere = doc.activeElement === doc.body || host.contains(doc.activeElement);
      if (panel && this.focusPanel) {
        this.focusPanel = false;
        if (stillHere) panel.querySelector<HTMLButtonElement>('.panel__close')?.focus();
      } else if (launcher && this.restoreFocus) {
        this.restoreFocus = false;
        if (stillHere) launcher.focus();
      }
    });
    // Restore once after Angular has assigned bound input values. Doing this
    // synchronously in the constructor reads input defaults, then immediately
    // writes those defaults to storage and masks a consumer-provided
    // defaultOpen=true on first load.
    afterNextRender(() => {
      const restore = createPersistence(this.storageKey());
      const persistedOpen = restore.read<boolean>('open');
      if (!this.open()) {
        this.open.set(persistedOpen ?? this.defaultOpen());
      }
      const persistedDock = restore.read<DockPosition>('dock');
      this.dockState.set(persistedDock ?? this.dock());
      const persistedTab = restore.read<string>('tab');
      if (persistedTab) this.activeTabId.set(persistedTab);
      this.hydrated.set(true);
    });

    // Write-through effect — reads each writable signal so subsequent
    // changes trigger a fresh run that writes them all to storage.
    effect(() => {
      if (!this.hydrated()) return;
      const p = createPersistence(this.storageKey());
      p.write('open', this.open());
      p.write('dock', this.dockState());
      p.write('tab', this.activeTabId());
    });

    // Auto-dock: when the panel transitions from closed → open AND a
    // sibling <chat-sidebar> exists on the page AND the user hasn't
    // overridden the dock this session, prefer bottom-dock so the two
    // panels coexist without stacking on the right edge.
    effect(() => {
      const isOpen = this.open();
      if (!isOpen) return;
      if (this.userDockOverride()) return;
      if (typeof document === 'undefined') return;
      if (!document.querySelector('chat-sidebar')) return;
      this.dockState.set('bottom');
    });
  }

  protected launch(): void {
    this.focusPanel = true;
    this.setOpen(true);
  }

  setOpen(value: boolean): void {
    if (!value) {
      const host = this.hostEl.nativeElement;
      this.restoreFocus = host.contains(host.ownerDocument.activeElement);
      this.focusPanel = false;
    }
    this.open.set(value);
    this.openChange.emit(value);
  }

  setDock(next: DockPosition): void {
    this.userDockOverride.set(true);
    this.dockState.set(next);
    this.dockChange.emit(next);
  }

  setActiveTab(id: string): void {
    this.activeTabId.set(id);
  }

  @HostListener('document:keydown.escape', ['$event'])
  protected onEsc(event: Event): void {
    if (!this.open() || (event instanceof KeyboardEvent && event.isComposing) || event.defaultPrevented) return;
    const doc = this.hostEl.nativeElement.ownerDocument;
    if (doc.querySelector('dialog[open], [aria-modal="true"]')) return;
    const target = event.target;
    if (target instanceof Element && target.closest('chat-popup, chat-sidebar, [role="listbox"], [role="menu"]')) return;
    event.preventDefault();
    this.setOpen(false);
  }

  /**
   * Click-outside dismiss. When the panel is open, any click whose
   * composed path doesn't include our host element closes the panel.
   */
  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open() || !this.closeOnOutsideClick()) return;
    const path = event.composedPath();
    if (path.includes(this.hostEl.nativeElement) || path.some(node =>
      node instanceof Element && node.matches('dialog, [aria-modal="true"], [role="menu"], [role="listbox"]')
    )) return;
    this.setOpen(false);
  }
}
