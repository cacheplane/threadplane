import { Component, ChangeDetectionStrategy, DestroyRef, computed, inject } from '@angular/core';
import { ChatComponent, ChatApprovalCardComponent, ChatInterruptTemplateDirective, ChatWelcomeSuggestionComponent, type ChatApprovalAction } from '@threadplane/angular/chat';
import { injectAgent, withAgentOverrides } from '@threadplane/angular';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';
import type { MeetingApproval } from '../../../shared/approval-policy';
import type { Session } from '@threadplane/ag-ui';
import { observeMeeting } from './meeting-session';

const WELCOME_SUGGESTIONS = [
  // label asserted by e2e (aws-strands.spec.ts) — do not change.
  {
    label: 'Book the Q3 roadmap review',
    value: 'Book a Q3 roadmap review meeting with the platform team on Tuesday.',
    description: 'Availability lookup, then book_meeting pauses for human approval.',
  },
  {
    label: 'Book a design critique',
    value: 'Book a design critique with the web team on Thursday.',
    description: 'Same interrupt pattern on a different day.',
  },
] as const;

interface Availability {
  day?: string;
  slots?: string[];
}

interface Booking {
  topic?: string;
  slot?: string;
  status?: string;
}

/** The schedule follows snapshots. Only a verified book_meeting result can produce a receipt. */
@Component({
  selector: 'app-aws-strands',
  standalone: true,
  imports: [
    ChatComponent,
    ChatApprovalCardComponent,
    ChatInterruptTemplateDirective,
    ChatWelcomeSuggestionComponent,
    ExampleChatLayoutComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <example-chat-layout example="runtimes/aws-strands"
      title="AWS Strands meetings"
      description="Review a fictional meeting, then approve or decline it. No real meeting is booked."
    >
      <button headerActions type="button" (click)="newConversation(conversation)">New conversation</button>
      <chat #conversation main placeholder="Ask about a fictional meeting…" [welcomeDisabled]="true" [agent]="agent" class="flex-1 min-w-0">
        <p chatFooterStatus role="status" class="example-submission-status">{{ status() }}</p>
        <div chatWelcomeSuggestions>
          @for (s of suggestions; track s.value) {
            <chat-welcome-suggestion
              [label]="s.label"
              [value]="s.value"
              [description]="s.description"
              (selected)="send($event)"
            />
          }
        </div>
        <!-- region approval-card -->
        <ng-template chatInterruptTemplate>
          @if (proposal(); as current) {
            <chat-approval-card
              [agent]="agent"
              title="Booking approval required"
              (action)="onAction($event, current)"
            >
              <ng-template #body>
                <div class="approval-body">
                  <div class="approval-row">
                    <span class="approval-label">Topic</span>
                    <strong>{{ current.meeting.topic }}</strong>
                  </div>
                  <div class="approval-row">
                    <span class="approval-label">Slot</span>
                    <strong>{{ current.meeting.slot }}</strong>
                  </div>
                </div>
              </ng-template>
            </chat-approval-card>
          }
        </ng-template>
        <!-- endregion -->
      </chat>
      <div sidebar class="state-panel" data-testid="schedule-state">
        <h2 class="state-title">Shared state — schedule</h2>
        @if (availability(); as a) {
          <section class="state-section">
            <h3 class="state-heading">Availability — {{ a.day }}</h3>
            <ul class="slot-list">
              @for (slot of a.slots; track slot) {
                <li class="slot">{{ slot }}</li>
              }
            </ul>
          </section>
        }
        @if (booking(); as b) {
          <section class="state-section" data-testid="booking-state">
            <h3 class="state-heading">Booking snapshot — {{ b.status }}</h3>
            <dl class="state-grid">
              <dt>Topic</dt><dd>{{ b.topic }}</dd>
              <dt>Slot</dt><dd>{{ b.slot }}</dd>
            </dl>
          </section>
        }
        @if (!availability() && !booking()) {
          <p class="state-empty">Ask for a meeting to see the available times.</p>
        }
        <!-- region booking-receipt -->
        @if (receipt(); as r) {
          <section class="state-section receipt" aria-label="Booking receipt">
            <h3 class="state-heading">Booking receipt</h3>
            <dl class="state-grid">
              <dt>Status</dt><dd>{{ r.status }}</dd>
              <dt>Topic</dt><dd>{{ r.topic }}</dd>
              <dt>Slot</dt><dd>{{ r.slot }}</dd>
              <dt>Decision ID</dt><dd><code>{{ r.decisionId }}</code></dd>
              <dt>Reservation</dt><dd><code>{{ r.reservation ?? 'None' }}</code></dd>
            </dl>
          </section>
        }
        <!-- endregion -->
      </div>
    </example-chat-layout>
  `,
  styles: [`
    .receipt {
      padding-top: 12px;
      border-top: 1px solid var(--tplane-chat-separator);
    }

    .state-title {
      margin: 0 0 12px;
      font-size: var(--tplane-chat-font-size-sm);
      color: var(--tplane-chat-text-muted);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .state-section {
      margin-bottom: 16px;
    }

    .state-heading {
      margin: 0 0 6px;
      font-size: var(--tplane-chat-font-size-sm);
      font-weight: 600;
    }

    .slot-list {
      margin: 0;
      padding-left: 18px;
      font-size: var(--tplane-chat-font-size-sm);
    }

    .slot {
      margin: 2px 0;
    }

    .state-grid {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 6px 12px;
      margin: 0;
    }

    .state-grid dt {
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
    }

    .state-grid dd {
      margin: 0;
      overflow-wrap: anywhere;
      font-size: var(--tplane-chat-font-size-sm);
    }

    .state-empty {
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
      font-style: italic;
    }

    .approval-body {
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: var(--tplane-chat-text);
    }

    .approval-row {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }

    .approval-label {
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
    }

    .receipt code {
      font-size: var(--tplane-chat-font-size-xs);
      font-family: var(--tplane-chat-font-mono);
    }
  `],
})
export class AwsStrandsComponent {
  protected readonly suggestions = WELCOME_SUGGESTIONS;

  private readonly source = injectAgent<Session>();
  private readonly owner = computed(() => {
    this.source.sessionEpoch();
    if (this.source.isThreadLoading() || !this.source.threadId()) return undefined;
    return observeMeeting(this.source, this.source.threadId());
  });
  protected readonly review = computed(() => this.owner()?.review());
  protected readonly receipt = computed(() => {
    const state = this.review();
    return state?.phase === 'verified' ? state.receipt : undefined;
  });

  // A pre-start server refusal may allow a native retry of the same answer.
  // Keep every chat command behind the same lock until this decision settles.
  private readonly locked = computed(() => {
    const phase = this.review()?.phase;
    return phase === 'answering' || phase === 'unknown' || phase === 'invalid';
  });
  protected readonly agent = withAgentOverrides(this.source, source => ({
    inputBlocked: computed(() => this.locked() ? { reason: 'decision' as const } : source.inputBlocked()),
    error: computed(() => this.locked() ? undefined : source.error()),
    submit: async (input, options) => this.locked() ? 'aborted' :
      this.owner()?.request(() => source.submit(input, options)) ?? 'aborted',
    retry: async () => this.locked() ? 'aborted' :
      this.owner()?.request(() => source.retry(), true) ?? 'aborted',
    // Editing or regenerating would discard history without undoing the booking.
    edit: undefined,
    regenerate: undefined,
  }));

  constructor() {
    const release = this.agent.onStop(() => this.owner()?.abandon());
    inject(DestroyRef).onDestroy(release);
  }

  protected readonly status = computed(() => {
    const state = this.review();
    switch (state?.phase) {
      case 'answering': return 'Sending decision…';
      case 'invalid': return 'Unable to verify this proposal. Start a new conversation.';
      case 'unknown': return 'Outcome unknown. Check the booking before trying again.';
      case 'verified': return 'Meeting ' + state.receipt.status + '.';
      case 'pending': return 'Review the meeting before deciding.';
      default: return this.agent.status() === 'running' ? 'Receiving response…' :
        this.agent.error() ? 'Response failed.' : 'Ready.';
    }
  });

  protected send(text: string): void {
    void this.agent.submit({ message: text });
  }

  protected newConversation(conversation: ChatComponent): void {
    this.agent.switchThread(null);
    conversation.clearDraft();
  }

  // region shared-state
  /** Shared state snapshotted from the backend (STATE_SNAPSHOT only). */
  private readonly sharedState = computed(() => {
    // The session declares no state type, so the document is cast at the read site.
    return this.agent.state() as { availability?: Availability; booking?: Booking } | undefined;
  });

  protected readonly availability = computed(() => {
    const a = this.sharedState()?.availability;
    return a && a.day !== undefined ? a : undefined;
  });

  protected readonly booking = computed(() => {
    const b = this.sharedState()?.booking;
    return b && b.topic !== undefined ? b : undefined;
  });
  // endregion

  // region approval-wiring
  protected readonly proposal = computed(() => {
    const state = this.review();
    return state?.phase === 'pending' ? state.proposal : undefined;
  });

  protected async onAction(action: ChatApprovalAction, shown: MeetingApproval): Promise<void> {
    const owner = this.owner();
    if (!owner || (action !== 'approve' && action !== 'cancel')) return;
    try {
      const intent = owner.begin(shown, action === 'approve');
      if (!intent) return;
      // region answer
      const { approval: p, approved } = intent;
      const outcome = await this.agent.resume(
        [{ interruptId: p.interruptId, status: 'resolved', value: { approved } }],
        { pause: p.pause }
      );
      // endregion
      owner.settle(outcome);
    } catch {
      owner.abandon();
    }
  }
  // endregion
}
