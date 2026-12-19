import { Component, computed, ElementRef, signal, viewChild } from '@angular/core';
import { ChatComponent, ChatTimelineSliderComponent } from '@threadplane/angular/chat';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';
import { injectAgent } from '@threadplane/angular';
import type { LangGraphSession } from '@threadplane/langgraph';

/**
 * TimelineComponent demonstrates conversation timeline navigation
 * with ChatComponent and ChatTimelineSliderComponent for scrubbing
 * through conversation checkpoints.
 */
@Component({
  selector: 'app-timeline',
  standalone: true,
  imports: [ChatComponent, ChatTimelineSliderComponent, ExampleChatLayoutComponent],
  template: `
    <example-chat-layout example="chat/timeline"
      title="Chat timeline"
      description="Select a saved checkpoint to preview it. Send always continues the current conversation. Fork from here uses the message in the composer to continue from the selected checkpoint."
    >
      <button headerActions type="button" [disabled]="isLoading() || refreshing()"
        (click)="newConversation(conversation)">New conversation</button>
      <!-- #region chat-surface -->
      <chat placeholder="Write a message…" #conversation [welcomeDisabled]="true" main [agent]="agent" class="flex-1 min-w-0">
        <p chatInputFooter class="example-composer-help">Enter to send. Shift+Enter adds a new line.</p>
        <p chatFooterStatus role="status" class="example-submission-status">{{ isLoading() ? 'Receiving response…' : agent.error() ? 'Response failed. Try again.' : 'Ready.' }}</p>
      </chat>
      <!-- #endregion -->
      <!-- #region timeline-panel -->
      <div sidebar class="panel">
          <button type="button" (click)="refresh()"
            [disabled]="!agent.threadId() || refreshing() || forking() || agent.status() === 'running'">
            Refresh checkpoints
          </button>
          <p role="status" class="info">{{ refreshStatus() }}</p>
        <chat-timeline-slider [agent]="agent"
          (replayRequested)="preview($event)" (forkRequested)="preview($event)" />
        @if (selection(); as checkpoint) {
          <section aria-label="Historical preview">
            <h3>Historical preview</h3>
            @for (line of previewMessages(); track $index) {
              <p class="info">{{ line }}</p>
            } @empty {
              <p class="info">No text at this checkpoint.</p>
            }
            <p class="info">Fork sends your current draft from this checkpoint.</p>
            <button type="button" [disabled]="isLoading() || forking() || refreshing()"
              (click)="fork(conversation)">Fork from here</button>
            <button type="button" [disabled]="forking()" (click)="preview(null)">Cancel preview</button>
            <p role="status">{{ feedback() }}</p>
          </section>
        } @else {
          <p class="info">Choose Replay or Fork to preview a checkpoint before sending anything.</p>
        }
      </div>
      <!-- #endregion -->
    </example-chat-layout>
  `,
  styles: [`
    .panel {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      background: var(--tplane-chat-bg);
      color: var(--tplane-chat-text);
    }

    .panel button {
      min-height: 44px;
      margin: 8px 6px 0 0;
      padding: 6px 10px;
      background: var(--tplane-chat-surface);
      color: inherit;
      border: 1px solid var(--tplane-chat-separator);
      border-radius: 8px;
    }
    .info {
      margin: 0.5rem 0 0;
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height);
    }
  `],
})
export class TimelineComponent {
  private readonly chat = viewChild.required<ChatComponent, ElementRef<HTMLElement>>(
    ChatComponent, { read: ElementRef },
  );
  private readonly source = signal<string | null>(null);
  protected readonly feedback = signal('');
  protected readonly forking = signal(false);
  protected readonly refreshing = signal(false);
  protected readonly refreshStatus = signal('');

  protected async refresh(): Promise<void> {
    if (!this.agent.threadId() || this.refreshing() || this.forking() || this.agent.status() === 'running') return;
    this.refreshing.set(true);
    this.refreshStatus.set('Refreshing checkpoints…');
    this.feedback.set('');
    try {
      if (!this.agent.load) {
        this.refreshStatus.set('History is unavailable for this connection.');
        return;
      }
      await this.agent.load();
      this.refreshStatus.set('Checkpoints refreshed.');
    } catch {
      this.refreshStatus.set('Could not refresh checkpoints. Try again.');
    } finally {
      this.refreshing.set(false);
    }
  }
  protected readonly selection = computed(() =>
    this.agent.checkpoints()?.find(checkpoint => checkpoint.id === this.source())
  );
  protected readonly previewMessages = computed(() => {
    const messages = this.selection()?.values['messages'];
    if (!Array.isArray(messages)) return [];
    return messages.flatMap(message =>
      message && typeof message.content === 'string' ? [message.content] : []
    );
  });

  protected preview(id: string | null) {
    if (this.forking()) return;
    this.source.set(id);
    this.feedback.set('');
  }

  protected async fork(conversation: ChatComponent) {
    const checkpointId = this.selection()?.id;
    if (!checkpointId || this.refreshing() || this.isLoading() || this.forking()) return;
    const input = this.chat().nativeElement.querySelector<HTMLTextAreaElement>('chat-input textarea');
    const message = input?.value.trim();
    if (!message) {
      this.feedback.set('Write a message in Chat, then return to Timeline to fork.');
      return;
    }
    this.refreshStatus.set('');
    this.forking.set(true);
    this.feedback.set('Starting a branch…');
    try {
      const outcome = await this.agent.submit({ message }, { run: { checkpointId } });
      if (outcome === 'success') {
        if (input?.value.trim() === message) conversation.clearDraft();
        this.source.set(null);
      } else {
        this.feedback.set('The branch was not confirmed. Check the conversation.');
      }
    } catch {
      this.feedback.set('Could not start a branch. Your draft is still available.');
    } finally {
      this.forking.set(false);
    }
  }

  protected newConversation(conversation: ChatComponent): void {
    if (this.isLoading() || this.forking()) return;
    this.refreshStatus.set('');
    this.preview(null);
    this.agent.switchThread(null);
    conversation.clearDraft();
  }

  // #region agent
  protected readonly agent = injectAgent<LangGraphSession>();
  /** True while a run streams: the agent has no separate loading flag. */
  protected readonly isLoading = computed(() => this.agent.status() === 'running');
  // #endregion
}
