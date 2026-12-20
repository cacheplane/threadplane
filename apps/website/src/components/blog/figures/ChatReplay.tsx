'use client';
import type { ReactNode } from 'react';

export interface ReplayTurn {
  id: string;
  /** `event` is a line between turns with no speaker, such as a wait. */
  role: 'user' | 'assistant' | 'event';
  text: ReactNode;
  /** An event still in progress, such as a wait; drawn with a spinner. */
  busy?: boolean;
}

export interface ReplayDecision {
  title: string;
  actions: { id: string; label: string; disabled?: boolean }[];
  onSelect(id: string): void;
  note?: ReactNode;
}

const SPEAKER = { user: 'Me', assistant: 'Assistant', event: null } as const;

/**
 * A conversation drawn the way the Threadplane chat draws one, for figures.
 *
 * It is plain markup, not the chat component: the full component is about
 * 160 KB of compressed script, too much to send for a picture of a chat.
 * Figures own the state and pass in how many turns to show.
 */
export function ChatReplay({
  label,
  turns,
  shown = turns.length,
  status,
  decision,
  after,
}: {
  label: string;
  turns: ReplayTurn[];
  shown?: number;
  status?: ReactNode;
  decision?: ReplayDecision | null;
  after?: ReactNode;
}) {
  return (
    <div className="blog-chat" role="group" aria-label={label}>
      <ol className="blog-chat-log" aria-live="polite">
        {turns.slice(0, shown).map((turn) => (
          <li key={turn.id} className="blog-chat-turn" data-role={turn.role} data-busy={turn.busy ? '' : undefined}>
            {SPEAKER[turn.role] ? <span className="blog-chat-speaker">{SPEAKER[turn.role]}</span> : null}
            <p className="blog-chat-text">{turn.text}</p>
          </li>
        ))}
      </ol>
      {status ? <p className="blog-chat-status">{status}</p> : null}
      {decision ? (
        <section className="blog-chat-decision" aria-label={decision.title}>
          <p className="blog-chat-decision-title">{decision.title}</p>
          <div className="blog-chat-decision-actions">
            {decision.actions.map((action, index) => (
              <button
                key={action.id}
                type="button"
                data-mdx-chrome
                data-primary={index === 0 ? '' : undefined}
                disabled={action.disabled}
                onClick={() => decision.onSelect(action.id)}
              >
                {action.label}
              </button>
            ))}
          </div>
          {decision.note ? <p className="blog-chat-decision-note">{decision.note}</p> : null}
        </section>
      ) : null}
      {after}
    </div>
  );
}
