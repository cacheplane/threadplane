import { Component, computed, ElementRef, viewChild } from '@angular/core';
import { ChatComponent } from '@threadplane/angular/chat';
import { ChatDebugComponent } from '@threadplane/angular/chat/debug';
import { injectAgent } from '@threadplane/angular';
import type { LangGraphSession } from '@threadplane/langgraph';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';

@Component({
  selector: 'app-debug',
  standalone: true,
  imports: [ChatComponent, ChatDebugComponent, ExampleChatLayoutComponent],
  styles: `
    /* The inspector publishes its measured border box on the document root. */
    example-chat-layout {
      box-sizing: border-box;
      padding-left: var(--tplane-chat-debug-claim-left, 0px);
      padding-right: var(--tplane-chat-debug-claim-right, 0px);
      padding-bottom: var(--tplane-chat-debug-claim-bottom, 0px);
    }
    :host-context([data-threadplane-chat-debug]) .open-debug { display: none; }
  `,
  template: `
    <example-chat-layout example="chat/debug"
      title="Chat debug"
      description="Ask an aviation question. Watch the answer, processing result and summary arrive, then inspect the observed saved state."
    >
      <button headerActions type="button" [disabled]="isLoading()"
        (click)="newConversation(conversation)">New conversation</button>
      <button headerActions type="button" class="open-debug" aria-label="Open chat devtools"
        (click)="debug.setOpen(true)">Devtools</button>
      <button prompt type="button" class="ex-prompt" [disabled]="isLoading()"
        (click)="prefillPrompt()">{{ prompt }}</button>
      <chat placeholder="Ask an aviation question…" #conversation [welcomeDisabled]="true" main [agent]="agent">
        <p chatFooterStatus role="status" class="example-submission-status">{{ isLoading() ? 'Receiving response…' : agent.error() ? 'Response failed. Try again.' : 'Ready.' }}</p>
      </chat>
    </example-chat-layout>
    <chat-debug #debug [agent]="agent" launcher="none" [closeOnOutsideClick]="false" />
  `,
})
export class DebugPageComponent {
  private readonly chat = viewChild.required<ChatComponent, ElementRef<HTMLElement>>(
    ChatComponent, { read: ElementRef },
  );
  protected readonly prompt = 'What is a jet bridge?';

  protected prefillPrompt(): void {
    const input = this.chat().nativeElement.querySelector<HTMLTextAreaElement>('chat-input textarea');
    if (!input) return;
    if (!input.value) {
      input.value = this.prompt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.focus();
  }

  protected newConversation(conversation: ChatComponent): void {
    if (this.isLoading()) return;
    this.agent.switchThread(null);
    conversation.clearDraft();
  }

  protected readonly agent = injectAgent<LangGraphSession>();
  /** True while a run streams: the agent has no separate loading flag. */
  protected readonly isLoading = computed(() => this.agent.status() === 'running');
}
