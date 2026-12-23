'use client';
import { useEffect, useRef, type ReactNode } from 'react';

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
  const root = useRef<HTMLDivElement>(null);
  const keepFocus = useRef(false);

  // A choice usually replaces or disables the button that was pressed. Move
  // focus to what replaced it so keyboard and screen-reader users stay here.
  // Each result is announced once (guide §6): moving focus to `after` reads
  // it, so `after` is not a live region. A result that lands in the log is
  // read by the log's live region, so focus goes to the chat itself rather
  // than into the log, which would read it a second time.
  useEffect(() => {
    if (!keepFocus.current) return;
    keepFocus.current = false;
    const chat = root.current;
    const target =
      chat?.querySelector<HTMLElement>('.blog-chat-decision button:not(:disabled)') ??
      (chat?.querySelector('.blog-chat-after')?.childElementCount
        ? chat.querySelector<HTMLElement>('.blog-chat-after')
        : chat);
    target?.focus();
  });

  return (
    <div ref={root} className="blog-chat" role="group" aria-label={label} tabIndex={-1}>
      {/* Live for playback, when focus stays on the figure's own controls. */}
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
        <div className="blog-chat-decision" role="group" aria-label={decision.title}>
          <p className="blog-chat-decision-title">{decision.title}</p>
          <div className="blog-chat-decision-actions">
            {decision.actions.map((action, index) => (
              <button
                key={action.id}
                type="button"
                data-mdx-chrome
                data-primary={index === 0 ? '' : undefined}
                disabled={action.disabled}
                onClick={() => {
                  keepFocus.current = true;
                  decision.onSelect(action.id);
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
          {decision.note ? <p className="blog-chat-decision-note">{decision.note}</p> : null}
        </div>
      ) : null}
      {/* Fills only after a decision, which moves focus here. */}
      <div className="blog-chat-after" tabIndex={-1}>
        {after}
      </div>
    </div>
  );
}
