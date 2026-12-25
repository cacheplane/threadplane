import {
  Component, computed, contentChild, input, output,
  TemplateRef, ChangeDetectionStrategy,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import type { Agent, AgentCheckpoint } from '../../agent';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Lists selectable checkpoints newest first. A projected template replaces the default rows. */
@Component({
  selector: 'chat-timeline',
  standalone: true,
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, `
    .chat-timeline {
      display: grid;
      gap: var(--tplane-chat-space-2);
      list-style: none;
      margin: 0;
      padding: 0;
      font-size: var(--tplane-chat-font-size);
      line-height: var(--tplane-chat-line-height);
    }
    li { min-width: 0; }
    .chat-timeline__button {
      display: flex;
      align-items: flex-start;
      gap: var(--tplane-chat-space-3);
      width: 100%;
      padding: 10px var(--tplane-chat-space-3);
      border: 1px solid var(--tplane-chat-separator);
      border-radius: var(--tplane-chat-radius-button);
      background: var(--tplane-chat-surface);
      color: var(--tplane-chat-text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .chat-timeline__button:hover { background: var(--tplane-chat-surface-alt); }
    .chat-timeline__button[aria-current] {
      background: var(--tplane-chat-primary);
      border-color: var(--tplane-chat-primary);
      color: var(--tplane-chat-on-primary);
    }
    .chat-timeline__button:focus-visible {
      outline: 2px solid var(--tplane-chat-focus-ring);
      outline-offset: 3px;
    }
    .chat-timeline__marker {
      flex: none;
      min-width: 1.5em;
      border: 1px solid currentColor;
      border-radius: 50%;
      text-align: center;
    }
    .chat-timeline__label { white-space: pre-wrap; overflow-wrap: anywhere; }
    @media (forced-colors: active) {
      .chat-timeline__button[aria-current] { border: 2px solid Highlight; }
    }
  `],
  template: `
    @if (templateRef(); as template) {
      @for (cp of history(); track $index) {
        <ng-container
          [ngTemplateOutlet]="template"
          [ngTemplateOutletContext]="{ $implicit: cp, index: $index, isSelected: cp.id !== undefined && cp.id === selectedId() }"
        />
      }
    } @else if (history().length) {
      <ol class="chat-timeline" role="list" [attr.aria-label]="label()">
        @for (cp of history(); track cp.id ?? $index) {
          <li>
            <button type="button" class="chat-timeline__button"
                    [attr.aria-current]="cp.id !== undefined && cp.id === selectedId() ? 'true' : null"
                    (click)="selectCheckpoint(cp)">
              <span aria-hidden="true" class="chat-timeline__marker">{{ $index + 1 }}</span>
              <span class="chat-timeline__label">{{ cp.label || 'Step ' + ($index + 1) }}</span>
            </button>
          </li>
        }
      </ol>
    }
  `,
})
export class ChatTimelineComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();
  /** Selected checkpoint ID. Selection changes only when the owner updates this input. */
  readonly selectedId = input<string | null>();
  /** Accessible name of the default checkpoint list. */
  readonly label = input('Checkpoints');

  readonly checkpointSelected = output<AgentCheckpoint>();

  readonly templateRef = contentChild(TemplateRef);

  /**
   * The checkpoints as rendered: newest first, so template index 0 is the
   * latest one. `agent.checkpoints()` itself is oldest first.
   */
  readonly history = computed<readonly AgentCheckpoint[]>(() => [...(this.agent().checkpoints() ?? [])].reverse());

  selectCheckpoint(cp: AgentCheckpoint): void {
    this.checkpointSelected.emit(cp);
  }
}
