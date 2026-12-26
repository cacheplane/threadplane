// libs/angular/chat/src/lib/compositions/chat-popup/chat-popup.component.ts
import { Component, ChangeDetectionStrategy, input, model, inject, DOCUMENT, effect, output, contentChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Agent } from '../../agent';
import type { ViewRegistry } from '@threadplane/angular/render';
import type { ChatA2uiRenderer } from '../chat/chat-a2ui';
import type { ChatIntelligentUiInputs, ChatIntelligentUiRenderer } from '../chat/chat-intelligent-ui';
import type { ClientToolRegistry } from '../../client-tools/tool-def';
import { ChatComponent } from '../chat/chat.component';
import { ChatInterruptTemplateDirective } from '../chat/chat-interrupt-template.directive';
import type { ChatSelectOption } from '@threadplane/angular/chat/select';
import { ChatLauncherButtonComponent } from '../../primitives/chat-launcher-button/chat-launcher-button.component';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { installFixedChatViewport } from '../shared/fixed-viewport';
import { installChatSurfaceFocus } from '../shared/surface-focus';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Hosts an agent chat in a toggleable popup with a launcher and configurable keyboard shortcut. */
@Component({
  selector: 'chat-popup',
  standalone: true,
  imports: [ChatComponent, ChatLauncherButtonComponent, ChatInterruptTemplateDirective, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, `
    :host {
      position: fixed;
      --popup-inset: calc(var(--tplane-chat-launcher-offset-x) + var(--tplane-chat-debug-claim-right, 0px) + env(safe-area-inset-right, 0px));
      --popup-bottom: calc(var(--tplane-chat-debug-claim-bottom, 0px) + env(safe-area-inset-bottom, 0px));
      bottom: calc(var(--tplane-chat-launcher-offset-y) + var(--popup-bottom));
      inset-inline-end: var(--popup-inset);
      z-index: var(--tplane-chat-z-overlay-content, 30);
    }
    :host(:dir(rtl)) {
      --popup-inset: calc(var(--tplane-chat-launcher-offset-x) + var(--tplane-chat-debug-claim-left, 0px) + env(safe-area-inset-left, 0px));
    }
    .chat-popup__launcher { position: relative; }
    .chat-popup__window {
      position: fixed;
      top: calc(var(--tplane-chat-viewport-top, 0px) + max(1rem, calc(var(--tplane-chat-viewport-height, 100dvh) - var(--popup-bottom) - 5rem - var(--tplane-chat-popup-height))));
      inset-inline-end: var(--popup-inset);
      box-sizing: border-box;
      width: min(24rem, calc(100vw - var(--tplane-chat-debug-claim-right, 0px) - var(--tplane-chat-debug-claim-left, 0px) - 2rem));
      height: var(--tplane-chat-popup-height);
      max-height: calc(var(--tplane-chat-viewport-height, 100dvh) - var(--popup-bottom) - 6rem);
      background: var(--tplane-chat-bg);
      border: 1px solid var(--tplane-chat-separator);
      border-radius: var(--tplane-chat-radius-sheet);
      box-shadow: var(--tplane-chat-elevation-float);
      transform-origin: bottom right;
      transform: scale(0.95) translateY(20px);
      opacity: 0;
      pointer-events: none;
      transition: transform var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease), opacity var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .chat-popup__window[data-open="true"] {
      transform: scale(1) translateY(0);
      opacity: 1;
      pointer-events: auto;
    }
    @media (max-width: 640px) {
      .chat-popup__launcher[data-open="true"] { display: none; }
      .chat-popup__window {
        inset: var(--tplane-chat-viewport-top, 0px) var(--tplane-chat-debug-claim-right, 0px) auto var(--tplane-chat-debug-claim-left, 0px);
        width: auto;
        height: calc(var(--tplane-chat-viewport-height, 100dvh) - var(--tplane-chat-debug-claim-bottom, 0px));
        max-height: none;
        padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
        border-radius: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) { .chat-popup__window { transition: none; } }
    .chat-popup__close:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: -3px; }
    .chat-popup__close {
      position: absolute; top: calc(6px + env(safe-area-inset-top, 0px)); inset-inline-end: 4px;
      width: 44px; height: 44px;
      background: transparent; border: 0; cursor: pointer;
      color: var(--tplane-chat-text-muted);
      border-radius: 50%;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .chat-popup__close:hover { background: var(--tplane-chat-surface-alt); color: var(--tplane-chat-text); }
  `],
  template: `
    <div class="chat-popup__launcher" [attr.data-open]="open()">
      <chat-launcher-button (clicked)="toggle()" />
    </div>
    <div class="chat-popup__window" [attr.data-open]="open() ? 'true' : 'false'" [attr.inert]="open() ? null : ''" [attr.aria-hidden]="open() ? 'false' : 'true'" role="dialog" aria-label="Chat" aria-modal="false">
      <button type="button" class="chat-popup__close" (click)="closeWindow()" aria-label="Close chat">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <chat
        style="--chat-window-header-end: 56px"
        [agent]="agent()"
        [views]="views()"
        [a2ui]="a2ui()"
        [intelligentUi]="intelligentUi()"
        [intelligentUiLabels]="intelligentUiLabels()"
        [clientTools]="clientTools()"
        [modelOptions]="modelOptions()"
        [showModelPicker]="showModelPicker()"
        [selectedModel]="selectedModel()"
        (selectedModelChange)="selectedModel.set($event)"
        (regenerate)="regenerate.emit()"
        (edit)="edit.emit($event)"
        (branchChange)="branchChange.emit($event)"
        (rate)="rate.emit($event)"
        (ratingChange)="ratingChange.emit($event)"
        (messageCopy)="messageCopy.emit($event)"
      >
        <ng-content select="[chatHeader]" chatHeader />
        <ng-content select="[chatWelcomeSuggestions]" chatWelcomeSuggestions />
        @if (interruptTemplate(); as renderer) {
          <ng-template chatInterruptTemplate let-agent let-interrupt="interrupt" let-interrupts="interrupts">
            <ng-container [ngTemplateOutlet]="renderer.templateRef"
              [ngTemplateOutletContext]="{ $implicit: agent, interrupt: interrupt, interrupts: interrupts }" />
          </ng-template>
        }
      </chat>
    </div>
  `,
})
export class ChatPopupComponent {
  protected readonly chatRuntime = injectChatRuntime();
  protected readonly interruptTemplate = contentChild(ChatInterruptTemplateDirective);
  readonly agent = input.required<Agent>();
  /** The json-render view registry, forwarded to the inner `<chat [views]>`. */
  readonly views = input<ViewRegistry | undefined>(undefined);
  /** Passed to the inner `<chat [a2ui]>`; see `ChatComponent.a2ui`. */
  readonly a2ui = input<ChatA2uiRenderer | undefined>(undefined);
  /** Passed to the inner `<chat [intelligentUi]>`; see `ChatComponent.intelligentUi`. */
  readonly intelligentUi = input<ChatIntelligentUiRenderer | undefined>(undefined);
  /** Passed to the inner `<chat [intelligentUiLabels]>`; see `ChatComponent.intelligentUiLabels`. */
  readonly intelligentUiLabels = input<Partial<ChatIntelligentUiInputs['labels']> | undefined>(undefined);
  /** Frontend-declared client tools forwarded to the inner `<chat>`. */
  readonly clientTools = input<ClientToolRegistry | undefined>(undefined);
  /** Forwarded to the inner <chat>. When non-empty, a model picker pill
   * renders in the chat-input chrome. */
  readonly modelOptions = input<readonly ChatSelectOption[]>([]);
  /**
   * Forwarded to the inner `<chat>`. When `false`, hides the
   * auto-rendered model picker even with non-empty `modelOptions`.
   * Use this in narrow surfaces (the chat-sidebar panel is 28rem
   * wide; chat-popup is 24rem) where the picker crowds the input.
   * Defaults to `true`.
   */
  readonly showModelPicker = input<boolean>(true);
  /** Two-way bound current model value. */
  readonly selectedModel = model<string>('');
  readonly open = model(false);
  /**
   * Keyboard shortcut (single key) that toggles the popup with cmd (mac)
   * or ctrl (other). Set to `null` to disable. Default: 'k' — matches the
   * widely-used cmd/ctrl+K convention.
   */
  readonly shortcut = input<string | null>('k');
  /** Close the popup on Escape (default true). */
  readonly closeOnEscape = input<boolean>(true);
  /** Emitted when the user clicks the regenerate button on an assistant message. */
  readonly regenerate = output<void>();
  /** Emitted when the edited run finishes, whatever its outcome; not for an edit the session refused. See `ChatComponent.edit`. */
  readonly edit = output<{ messageId: string; content: string }>();
  /** Emitted with the agent's branch each time it changes; see `ChatComponent.branchChange`. */
  readonly branchChange = output<string | undefined>();
  /** Emitted when the user rates an assistant message. */
  readonly rate = output<{ messageIndex: number; rating: 'up' | 'down' }>();
  /** Resulting selection for an assistant message. Selecting the same rating again clears it. */
  readonly ratingChange = output<{ messageIndex: number; rating: 'up' | 'down' | null }>();
  /** Emitted when the user copies an assistant message. */
  readonly messageCopy = output<{ messageIndex: number; content: string }>();

  private readonly document = inject(DOCUMENT);

  constructor() {
    installFixedChatViewport();
    installChatSurfaceFocus(this.open, '.chat-popup__window', '.chat-popup__close', '.chat-popup__launcher button');
    effect((onCleanup) => {
      // Re-bind whenever shortcut/closeOnEscape change.
      const shortcut = this.shortcut();
      const closeOnEscape = this.closeOnEscape();
      const win = this.document.defaultView;
      if (!win) return;
      const isMac = /Mac|iPhone|iPad/i.test(win.navigator.platform || win.navigator.userAgent);
      const handler = (e: KeyboardEvent): void => {
        if (e.defaultPrevented || e.isComposing || this.document.querySelector('dialog[open], [aria-modal="true"]')) return;
        if (shortcut && e.key.toLowerCase() === shortcut.toLowerCase() && (isMac ? e.metaKey : e.ctrlKey)) {
          e.preventDefault();
          this.toggle();
          return;
        }
        if (closeOnEscape && this.open() && e.key === 'Escape') {
          e.preventDefault();
          this.closeWindow();
        }
      };
      win.addEventListener('keydown', handler);
      onCleanup(() => win.removeEventListener('keydown', handler));
    });
  }

  toggle(): void { this.open.update((v) => !v); }
  openWindow(): void { this.open.set(true); }
  closeWindow(): void { this.open.set(false); }
}
