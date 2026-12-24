'use client';
import { useEffect, useRef, useState } from 'react';
import { InlineCode } from '../ask-a-human/inline-code';
import { Figure } from '../Figure';
import { agUiApprovalsScenario as s, type AnswerId, type PressId } from './scenario';

const ANSWER: Partial<Record<PressId, AnswerId>> = { approve: 'approve', save: 'edit', decline: 'decline' };

/**
 * Figure 2 of the AG-UI approvals post: the refund card, live, beside a log of
 * what each press sends. Opens after the operator has typed an answer, which
 * sends nothing.
 */
export function AnswerOnceFigure() {
  const [log, setLog] = useState<readonly PressId[]>(['typed']);
  const next = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const answered = log.find((press) => ANSWER[press]);
  const answer = answered && ANSWER[answered];
  const editing = !answer && log.includes('edit');
  // The card leaves this line. An answer from the edit form replaces the card, so it has none.
  const record = answered && !log.includes('edit') ? s.presses[answered].record : undefined;

  // The button just pressed can disappear, so focus moves to the one that replaces it.
  useEffect(() => {
    if (moved.current) next.current?.focus();
    moved.current = false;
  }, [log]);

  const press = (id: PressId) => {
    moved.current = id !== 'typed' && id !== 'again';
    setLog((entries) => [...entries, id]);
  };
  const reset = () => {
    moved.current = true;
    setLog([]);
  };
  const last = log.at(-1);

  return (
    <Figure
      number={2}
      width="wide"
      caption="Try to answer it twice. Only Issue refund, Save and Don’t refund reach the server, and only the first one you press."
    >
      <div className="blog-rt">
        <div className="blog-rt-panes">
          <section className="blog-stream-pane" aria-label="The chat">
            <p className="blog-stream-heading">The chat</p>
            {answer ? (
              <div className="blog-chat blog-stream-chat">
                {record ? <p className="blog-chat-record">{record}</p> : null}
                <p className="blog-chat-text">
                  <InlineCode text={s.receipts[answer]} />
                </p>
                <div className="blog-chat-decision-actions">
                  <button ref={next} type="button" data-mdx-chrome onClick={() => press('again')}>
                    Answer again
                  </button>
                  <button type="button" data-mdx-chrome onClick={reset}>
                    Start over
                  </button>
                </div>
              </div>
            ) : (
              <div className="blog-chat blog-stream-chat">
                <div className="blog-chat-decision">
                  {editing ? (
                    <p>{s.card.editing}</p>
                  ) : (
                    <>
                      <p className="blog-chat-decision-title">{s.card.title}</p>
                      <p>{s.card.body}</p>
                    </>
                  )}
                  <div className="blog-chat-decision-actions">
                    {editing ? (
                      <button ref={next} type="button" data-mdx-chrome data-primary onClick={() => press('save')}>
                        Save $40
                      </button>
                    ) : (
                      <>
                        <button ref={next} type="button" data-mdx-chrome data-primary onClick={() => press('approve')}>
                          Issue refund
                        </button>
                        <button type="button" data-mdx-chrome onClick={() => press('edit')}>
                          Edit
                        </button>
                      </>
                    )}
                    <button type="button" data-mdx-chrome onClick={() => press('decline')}>
                      Don’t refund
                    </button>
                  </div>
                </div>
                <div className="blog-chat-decision-actions">
                  <button type="button" data-mdx-chrome onClick={() => press('typed')}>
                    Type “Yes, go ahead”
                  </button>
                </div>
              </div>
            )}
          </section>
          <section className="blog-stream-pane" aria-label="What the server hears">
            <p className="blog-stream-heading">What the server hears</p>
            <div className="blog-answers">
              <p className="blog-answers-count">{s.requests[answer ? 1 : 0]}</p>
              <ol>
                {log.map((id, index) => (
                  <li key={index} data-sent={s.presses[id].sent ? '' : undefined}>
                    <span className="blog-answers-press">{s.presses[id].label}</span>
                    {s.presses[id].sent ? <code>{s.presses[id].sent}</code> : <span>{s.nothing}</span>}
                    <span className="blog-answers-why">{s.presses[id].why}</span>
                  </li>
                ))}
              </ol>
            </div>
            <p className="blog-visually-hidden" role="status">
              {last ? (
                <>
                  {s.presses[last].sent ?? s.nothing}. {s.presses[last].why}
                </>
              ) : null}
            </p>
          </section>
        </div>
      </div>
    </Figure>
  );
}
