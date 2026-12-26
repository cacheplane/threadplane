// libs/angular/chat/src/lib/compositions/chat-sidebar/chat-sidebar.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  DOCUMENT,
  effect,
  inject,
  input,
  model,
  output,
  contentChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Agent } from '../../agent';
import type { ViewRegistry } from '@threadplane/angular/render';
import type { ChatA2uiRenderer } from '../chat/chat-a2ui';
import type { ChatIntelligentUiInputs, ChatIntelligentUiRenderer } from '../chat/chat-intelligent-ui';
import type { ClientToolRegistry } from '../../client-tools/tool-def';
import { ChatComponent } from '../chat/chat.component';
import { ChatInterruptTemplateDirective } from '../chat/chat-interrupt-template.directive';
import { ChatLauncherButtonComponent } from '../../primitives/chat-launcher-button/chat-launcher-button.component';
import type { ChatSelectOption } from '@threadplane/angular/chat/select';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { installFixedChatViewport } from '../shared/fixed-viewport';
import { installChatSurfaceFocus } from '../shared/surface-focus';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Hosts an agent chat in a toggleable side panel alongside projected application content. */
@Component({
  selector: 'chat-sidebar',
  standalone: true,
  imports: [ChatComponent, ChatLauncherButtonComponent, ChatInterruptTemplateDirective, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-push]': 'pushContent() ? "true" : "false"',
    '[attr.data-open]': 'open() ? "true" : "false"',
  },
  styles: [CHAT_HOST_TOKENS, `
    /* Flex row so the projected main content fills the area beside the panel
       and inherits the host's height (no hardcoded 100vh). Consumers thread
       height: 100% from their layout down to <chat-sidebar>; the content slot
       then fills it via flex. */
    :host { display: flex; height: 100%; min-height: 0; }
    .chat-sidebar__content {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 0;
      transition: margin-right var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    }
    :host([data-push="true"][data-open="true"]) .chat-sidebar__content {
      margin-right: var(--tplane-chat-sidebar-width-drawer, 28rem);
    }
    @media (max-width: 640px) {
      :host([data-push="true"][data-open="true"]) .chat-sidebar__content { margin-right: 0; }
    }
    .chat-sidebar__panel {
      position: fixed;
      top: var(--tplane-chat-viewport-top, 0px); right: 0;
      height: max(0px, calc(var(--tplane-chat-viewport-height, 100dvh) - var(--tplane-chat-debug-claim-bottom, 0px)));
      box-sizing: border-box;
      width: var(--tplane-chat-sidebar-width-drawer, 28rem);
      background: var(--tplane-chat-bg);
      border-left: 1px solid var(--tplane-chat-separator);
      box-shadow: var(--tplane-chat-elevation-float);
      transform: translateX(100%);
      transition: transform var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease), bottom var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
      z-index: var(--tplane-chat-z-overlay-content, 30);
      display: flex;
      flex-direction: column;
    }
    .chat-sidebar__panel[data-open="true"] { transform: translateX(0); }
    @media (max-width: 640px) {
      .chat-sidebar__panel {
        width: 100vw;
        padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
      }
    }
    .chat-sidebar__panel-header {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-sizing: border-box;
      padding-block: 5px;
      padding-inline: var(--tplane-chat-space-6) 4px;
      border-bottom: 1px solid var(--tplane-chat-separator);
      min-height: 56px;
    }
    .chat-sidebar__panel-title {
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: var(--tplane-chat-text);
      font-weight: 500;
      font-size: var(--tplane-chat-font-size-sm);
    }
    @media (prefers-reduced-motion: reduce) {
      .chat-sidebar__panel, .chat-sidebar__content, .chat-sidebar__launcher { transition: none; }
    }
    .chat-sidebar__close:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: -3px; }
    .chat-sidebar__close {
      flex: 0 0 auto;
      width: 44px; height: 44px;
      background: transparent; border: 0; cursor: pointer;
      color: var(--tplane-chat-text-muted);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .chat-sidebar__close:hover { background: var(--tplane-chat-surface-alt); color: var(--tplane-chat-text); }
    .chat-sidebar__launcher {
      position: fixed;
      bottom: calc(1rem + var(--tplane-chat-debug-claim-bottom, 0));
      right: calc(1rem + var(--tplane-chat-debug-claim-right, 0px) + env(safe-area-inset-right, 0px));
      z-index: var(--tplane-chat-z-overlay-content, 30);
      transition: bottom var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    }
    /* Hide the launcher when the sidebar is open — the close button on the
       panel handles dismissal, and the panel covers the launcher anyway. */
    :host([data-open="true"]) .chat-sidebar__launcher { display: none; }
  `],
  template: `
    <div class="chat-sidebar__content"><ng-content /></div>
    <div class="chat-sidebar__launcher">
      <chat-launcher-button (clicked)="toggle()" />
    </div>
    <aside class="chat-sidebar__panel" [attr.data-open]="open() ? 'true' : 'false'" [attr.inert]="open() ? null : ''" role="complementary" [attr.aria-hidden]="open() ? 'false' : 'true'">
      <div class="chat-sidebar__panel-header">
        <div class="chat-sidebar__panel-title">
          <ng-content select="[chatSidebarPanelTitle]" />
        </div>
        <button type="button" class="chat-sidebar__close" (click)="closeWindow()" aria-label="Close chat">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <chat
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
    </aside>
  `,
})
export class ChatSidebarComponent {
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
  /** Close the sidebar on Escape (default true). */
  readonly closeOnEscape = input<boolean>(true);
  readonly pushContent = input<boolean>(false);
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
    installChatSurfaceFocus(this.open, '.chat-sidebar__panel', '.chat-sidebar__close', '.chat-sidebar__launcher button');
    // Publish the right-edge claim while the panel is open. Peer panels
    // (e.g. chat-debug) read --tplane-chat-occupy-right to leave room.
    effect((onCleanup) => {
      if (typeof document === 'undefined') return;
      const html = document.documentElement;
      if (this.open()) {
        html.dataset['threadplaneChatSidebar'] = 'open';
      } else {
        delete html.dataset['threadplaneChatSidebar'];
      }
      // Clear the global claim when the sidebar is destroyed (not just closed).
      // Without this, unmounting while open (e.g. switching demo modes) leaves
      // data-threadplane-chat-sidebar="open" stuck on <html>, so peer panels
      // keep reserving --tplane-chat-occupy-right and a phantom gap persists.
      onCleanup(() => { delete html.dataset['threadplaneChatSidebar']; });
    });
    effect((onCleanup) => {
      const closeOnEscape = this.closeOnEscape();
      const win = this.document.defaultView;
      if (!win) return;
      const handler = (e: KeyboardEvent): void => {
        if (e.defaultPrevented || e.isComposing || this.document.querySelector('dialog[open], [aria-modal="true"]')) return;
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
