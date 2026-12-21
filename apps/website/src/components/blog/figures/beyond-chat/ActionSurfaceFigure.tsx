'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { dashboardScenario } from './scenario';

const s = dashboardScenario.surfaces;
type Answer = 'accept' | 'ignore';
const PENDING: readonly string[] = s.pending;

/**
 * Figure 2 of the beyond-chat post: one task in the chat demo, on three
 * surfaces. The question stays in the conversation, the answer is a table
 * view of the list_backups result, and the action is a decision bound to the
 * ids in the paused delete_backups call, which the table marks.
 */
export function ActionSurfaceFigure() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const reset = useRef(false);

  // Answering removes the buttons; focus moves to the result that replaced
  // them, and back to Accept after Start over.
  useEffect(() => {
    if (answer) result.current?.focus();
    else if (reset.current) first.current?.focus();
    reset.current = false;
  }, [answer]);

  const chosen = answer ? s[answer] : null;

  return (
    <Figure
      number={2}
      width="wide"
      caption="One cleanup, three surfaces. The question stays in the conversation, the answer is a table, and the decision names exactly the rows it will delete."
    >
      <div className="blog-surfaces">
        <section className="blog-surface" aria-label="Conversation">
          <p className="blog-surface-name">Conversation</p>
          <p className="blog-surface-message">{s.prompt}</p>
        </section>
        <section className="blog-surface" aria-label="View">
          <p className="blog-surface-name">View</p>
          <p className="blog-surface-title">{s.tableTitle}</p>
          <ul className="blog-surface-rows">
            {s.rows.map((row) => {
              const pending = PENDING.includes(row.id);
              return (
                <li key={row.id} data-pending={pending ? '' : undefined} data-retain={row.retain ? '' : undefined}>
                  <code>{row.id}</code>
                  {row.retain ? <span className="blog-surface-retain">retain</span> : null}
                  {pending ? <span className="blog-surface-mark">In the decision</span> : null}
                  <span className="blog-surface-date">{row.created}</span>
                  <span className="blog-surface-size">{row.sizeGb.toFixed(1) + ' GB'}</span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="blog-surface" aria-label="Control">
          <p className="blog-surface-name">Control</p>
          <div className="blog-surface-decision">
            <p className="blog-surface-decision-title">{s.panelTitle}</p>
            <p className="blog-surface-reason">{s.reason}</p>
            {chosen ? null : (
              <div className="blog-chat-decision-actions">
                <button ref={first} type="button" data-mdx-chrome data-primary onClick={() => setAnswer('accept')}>
                  {s.accept.label}
                </button>
                <button type="button" data-mdx-chrome onClick={() => setAnswer('ignore')}>
                  {s.ignore.label}
                </button>
              </div>
            )}
          </div>
          {chosen ? (
            <div ref={result} tabIndex={-1} className="blog-surface-result" data-answer={answer}>
              <p>{chosen.summary}</p>
              <code>{chosen.result}</code>
              <button
                type="button"
                data-mdx-chrome
                className="blog-stale-reset"
                onClick={() => {
                  reset.current = true;
                  setAnswer(null);
                }}
              >
                Start over
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </Figure>
  );
}
