import { Component, ChangeDetectionStrategy, computed, signal } from '@angular/core';
import { ChatComponent, ChatApprovalCardComponent, ChatInterruptTemplateDirective, ChatWelcomeSuggestionComponent, type ChatApprovalAction } from '@threadplane/angular/chat';
import { injectAgent } from '@threadplane/angular';
import type { Session, PauseId } from '@threadplane/ag-ui';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';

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

/**
 * Meeting scheduler cockpit example — AWS Strands backend.
 *
 * The whole point of this example: this component is byte-for-byte the same
 * kind of UI code every LangGraph-backed AG-UI example uses — `provideAgent`
 * + `injectAgent()` from `@threadplane/angular` over `createSession` from
 * `@threadplane/ag-ui`, the `@threadplane/angular/chat`
 * primitives — while the backend is a genuinely non-LangGraph runtime
 * (a Strands agent behind the ag-ui-strands bridge).
 *
 * Interrupts arrive as the protocol-standard
 * `RUN_FINISHED.outcome = { type: 'interrupt', interrupts: [...] }` (not the
 * LangGraph bridge's CUSTOM `on_interrupt`), and `agent.resume(responses)` goes
 * out as the protocol-standard top-level `resume` entry array keyed by
 * `interruptId`.
 *
 * Shared state is SNAPSHOT-only — the Strands bridge never emits
 * STATE_DELTA. The backend opts specific tools into outbound state via
 * per-tool ToolBehavior hooks, each of which emits a complete
 * STATE_SNAPSHOT ({ availability, booking }), rendered in the side panel.
 */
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
    <example-chat-layout
      title="AWS Strands meetings"
      description="Review a fictional meeting, then approve or decline it. No real meeting is booked."
    >
      <div main class="strands-shell">
      <chat placeholder="Ask about a fictional meeting…" [welcomeDisabled]="true" [agent]="agent" class="strands-chat">
        <p chatFooterStatus role="status" class="example-submission-status">{{ answering() ? 'Sending decision…' : agent.status() === 'running' ? 'Receiving response…' : confirmation() || (agent.error() ? 'Response failed.' : 'Ready.') }}</p>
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
          <!-- The approval sits at the end of the transcript, inline. -->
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
                        <strong>{{ current.topic }}</strong>
                      </div>
                      <div class="approval-row">
                        <span class="approval-label">Slot</span>
                        <strong>{{ current.slot }}</strong>
                      </div>
                  </div>
                </ng-template>
              </chat-approval-card>
            } @else if (!answering()) {
              <p role="alert">Unable to verify this proposal. Check its status before continuing.</p>
            }
          </ng-template>
        </chat>
        <aside class="state-panel" data-testid="schedule-state">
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
              <h3 class="state-heading">Booking — {{ b.status }}</h3>
              <dl class="state-grid">
                <dt>Topic</dt><dd>{{ b.topic }}</dd>
                <dt>Slot</dt><dd>{{ b.slot }}</dd>
              </dl>
            </section>
          }
          @if (!availability() && !booking()) {
            <p class="state-empty">Nothing scheduled yet — availability and the pending booking snapshot here.</p>
          }
        </aside>

        <!-- region approval-card -->
        <!-- endregion -->
      </div>
    </example-chat-layout>
  `,
  styles: [`
    .strands-shell {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 280px;
      gap: 16px;
      height: 100%;
    }

    .strands-chat {
      min-width: 0;
      height: 100%;
    }

    .state-panel {
      border-left: 1px solid var(--tplane-chat-separator);
      padding: 16px;
      overflow-y: auto;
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
      grid-template-columns: auto 1fr;
      gap: 6px 12px;
      margin: 0;
    }

    .state-grid dt {
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
    }

    .state-grid dd {
      margin: 0;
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

    .approval-code {
      color: var(--tplane-chat-text);
      font-family: var(--tplane-chat-font-mono);
    }

    @media (max-width: 720px) {
      .strands-shell {
        grid-template-columns: minmax(0, 1fr);
      }

      .state-panel {
        display: none;
      }
    }
  `],
})
export class AwsStrandsComponent {
  protected readonly suggestions = WELCOME_SUGGESTIONS;

  protected readonly agent = injectAgent<Session>();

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
  protected readonly answering = signal(false);
  protected readonly confirmation = signal('');
  protected readonly proposal = computed(() => {
    const decision = this.agent.decision();
    const run = this.agent.run();
    const end = run?.terminal;
    if (decision?.kind !== 'native' || decision.attempt || decision.command ||
        decision.interrupts.length !== 1 || run?.outcome !== 'paused' ||
        decision.sourceRunId !== run.id || end?.type !== 'RUN_FINISHED' ||
        end.threadId !== this.agent.threadId() || end.runId !== run.id ||
        end.outcome?.type !== 'interrupt') return undefined;
    const [interrupt] = decision.interrupts;
    const meeting = interrupt.metadata?.['reason'] as Partial<Booking> | undefined;
    if (interrupt.reason !== 'book_meeting' || interrupt.subagentRunId || interrupt.expiresAt ||
        typeof meeting?.topic !== 'string' || !meeting.topic.trim() ||
        typeof meeting.slot !== 'string' || !meeting.slot.trim()) return undefined;
    const rows = this.agent.transcript();
    const pending = rows.flatMap(row => row.role === 'assistant' && !row.subagentRunId ? row.toolCalls ?? [] : [])
      .filter(call => call.function.name === 'book_meeting' &&
        !rows.some(row => row.role === 'tool' && row.toolCallId === call.id));
    if (pending.length !== 1) return undefined;
    const [call] = pending;
    try {
      const args = JSON.parse(call.function.arguments);
      if (args.topic !== meeting.topic || args.slot !== meeting.slot || Object.keys(args).length !== 2) return undefined;
    } catch { return undefined; }
    return { pause: decision.id, interruptId: interrupt.id, source: run.id, thread: end.threadId,
      topic: meeting.topic, slot: meeting.slot, call: call.id };
  });

  protected send(text: string): void {
    this.confirmation.set('');
    void this.agent.submit({ message: text });
  }

  protected async onAction(action: ChatApprovalAction, shown: {pause: PauseId}): Promise<void> {
    const p = this.proposal();
    if (!p || p !== shown || this.answering() || (action !== 'approve' && action !== 'cancel')) return;
    const approved = action === 'approve';
    this.answering.set(true);
    this.confirmation.set('Outcome unknown. Check the booking before trying again.');
    try {
      const outcome = await this.agent.resume(
        [{ interruptId: p.interruptId, status: 'resolved', value: { approved } }],
        { pause: p.pause }
      );
      const run = this.agent.run();
      const end = run?.terminal;
      const results = this.agent.transcript().filter(m => m.role === 'tool' && m.toolCallId === p.call);
      const [row] = results;
      if (outcome !== 'success' || this.agent.decision() || run?.outcome !== 'success' ||
          end?.type !== 'RUN_FINISHED' || end.threadId !== p.thread || end.runId !== run.id ||
          run.id === p.source || end.outcome?.type !== 'success' || end.outcome.pendingToolCallIds?.length ||
          results.length !== 1 || row.role !== 'tool' || row.error || row.subagentRunId || typeof row.content !== 'string') return;
      const receipt = JSON.parse(row.content);
      const status = approved ? 'booked' : 'declined';
      if (receipt.decisionId === p.call && receipt.status === status && receipt.topic === p.topic &&
          receipt.slot === p.slot && receipt.reservation === (approved ? 'demo-' + p.call : null))
        this.confirmation.set('Meeting ' + status + '.');
    } catch {
      // A dropped stream or unreadable receipt leaves the decision unresolved.
    } finally {
      this.answering.set(false);
    }
  }
  // endregion
}
