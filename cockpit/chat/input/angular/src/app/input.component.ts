import { Component, computed, signal } from '@angular/core';
import {
  ChatInputComponent as ChatInputPrimitive,
  ChatMessageListComponent,
  ChatMessageComponent,
  ChatStreamingMdComponent,
  MessageTemplateDirective,
  markdownDocument,
  messageContent,
} from '@threadplane/angular/chat';
import { ExampleChatLayoutComponent, ExampleTranscriptDirective } from '@threadplane/example-layouts';
import { injectAgent } from '@threadplane/angular';
import type { LangGraphSession } from '@threadplane/langgraph';

/**
 * InputComponent showcases ChatInputComponent features including
 * keyboard handling, disabled state, and custom placeholder.
 * An inspector changes the composer settings and displays its live state.
 *
 * ChatMessageListComponent renders nothing on its own — it discovers
 * projected `<ng-template chatMessageTemplate="...">` blocks via
 * contentChildren. Templates are projected here so the conversation
 * surface actually displays user + assistant turns.
 */
@Component({
  selector: 'app-input',
  standalone: true,
  imports: [
    ChatInputPrimitive,
    ChatMessageListComponent,
    ChatMessageComponent,
    ChatStreamingMdComponent,
    MessageTemplateDirective,
    ExampleChatLayoutComponent,
    ExampleTranscriptDirective,
  ],
  template: `
    <example-chat-layout example="chat/input"
      title="Chat input"
      description="Try the keyboard shortcuts and customize your composer. You can draft your next message while a response arrives."
    >
      <button headerActions type="button" [disabled]="isLoading()"
        (click)="newConversation(composer)">New conversation</button>
      <section main class="chat-demo">
        <div class="message-scroll" exampleTranscript>
          <chat-message-list [agent]="agent">
            <ng-template chatMessageTemplate="human" let-message>
              <chat-message [role]="'user'">{{ messageContent(message) }}</chat-message>
            </ng-template>
            <ng-template chatMessageTemplate="ai" let-message let-i="index">
              <chat-message
                [role]="'assistant'"
                [streaming]="message.delivery.phase === 'streaming'"
                [current]="i === agent.messages().length - 1"
              >
                <chat-streaming-md
                  [document]="markdownDocument(messageContent(message), message.delivery)"
                />
              </chat-message>
            </ng-template>
            <ng-template chatMessageTemplate="tool" let-message><!-- hidden --></ng-template>
            <ng-template chatMessageTemplate="system" let-message>
              <chat-message [role]="'system'">{{ messageContent(message) }}</chat-message>
            </ng-template>
          </chat-message-list>
        </div>
        <!-- #region input-strip -->
        <fieldset class="input-strip" [disabled]="disabled()" aria-label="Message composer">
          <!-- chat-input submits to [agent] itself; (submitted) is a
               notification only — re-submitting it here would double the
               user message. -->
          <chat-input #composer [agent]="agent" [placeholder]="placeholder()"
            [submitOnEnter]="submitOnEnter()" (keydown)="alternateSend($event, composer)">
            <p chatInputFooter class="composer-help">{{ submitOnEnter()
              ? 'Enter to send. Shift+Enter adds a new line.'
              : 'Ctrl/Command+Enter to send. Enter adds a new line.' }}</p>
          </chat-input>
          <p role="status" class="example-submission-status">{{ isLoading() ? 'Receiving response…' : agent.error() ? 'Response failed. Try again.' : 'Ready.' }}</p>
        </fieldset>
        <!-- #endregion -->
      </section>
      <fieldset sidebar class="panel">
        <legend>Composer settings</legend>
        <label>Custom placeholder
          <input #hint type="text" [value]="placeholder()" (input)="placeholder.set(hint.value)" />
        </label>
        <label>
          <input #enter type="checkbox" [checked]="submitOnEnter()" (change)="submitOnEnter.set(enter.checked)" />
          Enter sends a message
        </label>
        <label>
          <input #disable type="checkbox" [checked]="disabled()" [disabled]="isLoading()"
            (change)="disabled.set(disable.checked)" />
          Disable message input
        </label>
        <!-- #region state-panel -->
        <dl>
          <dt>Draft</dt>
          <dd>{{ composer.messageText().trim() ? 'Unsent' : 'Empty' }}</dd>
          <dt>Activity</dt>
          <dd>{{ streamStatus() }}</dd>
        </dl>
        <!-- #endregion -->
      </fieldset>
    </example-chat-layout>
  `,
  styles: [`
    .chat-demo {
      display: flex;
      flex: 1 1 auto;
      min-width: 0;
      min-height: 0;
      flex-direction: column;
      background: var(--tplane-chat-bg);
      color: var(--tplane-chat-text);
    }

    .message-scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      background: var(--tplane-chat-bg);
    }

    .composer-help { margin: 6px 16px 0; color: var(--tplane-chat-text-muted); font-size: 14px; line-height: 22.4px; }

    .input-strip {
      border: 0;
      min-width: 0;
      margin: 0;
      padding: 0.5rem 0;
      border-top: 1px solid var(--tplane-chat-separator);
      background: var(--tplane-chat-surface);
    }

    .panel {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: 0;
      min-width: 0;
      padding: 12px;
      border: 1px solid var(--ex-border);
      border-radius: 8px;
    }
    legend { padding: 0 6px; font-weight: 600; }
    label { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    input[type="text"] {
      box-sizing: border-box;
      flex: 1 1 15rem;
      min-width: 0;
      max-width: 100%;
      padding: 7px;
      font: inherit;
      border: 1px solid var(--tplane-chat-text-muted);
      border-radius: 4px;
    }
    input[type="checkbox"] { width: 16px; height: 16px; margin: 0; }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 4px 12px;
      margin: 0;
      padding-top: 12px;
      border-top: 1px solid var(--ex-border);
    }
    dd { margin: 0; text-align: end; text-transform: capitalize; }
  `],
})
export class InputComponent {
  protected readonly placeholder = signal('Ask an aviation question…');
  protected readonly submitOnEnter = signal(true);
  protected readonly disabled = signal(false);

  protected alternateSend(event: KeyboardEvent, composer: ChatInputPrimitive): void {
    if (this.submitOnEnter() || this.disabled() || event.defaultPrevented ||
        event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.shiftKey ||
        event.isComposing || event.keyCode === 229 || !(event.target instanceof HTMLTextAreaElement)) return;
    event.preventDefault();
    composer.onSubmit();
  }

  protected newConversation(composer: ChatInputPrimitive): void {
    if (this.isLoading()) return;
    this.agent.switchThread(null);
    composer.clearDraft();
  }

  // #region agent-state
  protected readonly agent = injectAgent<LangGraphSession>();

  protected readonly streamStatus = computed(() => this.agent.status());
  protected readonly isLoading = computed(() => this.agent.status() === 'running');
  // #endregion
  protected readonly messageContent = messageContent;
  protected readonly markdownDocument = markdownDocument;
}
