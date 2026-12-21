'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { InlineCode } from '../ask-a-human/inline-code';
import { RefundCard } from './RefundCard';
import { refundScenario as s, type PathId } from './scenario';

/**
 * Figure 2 of the React approvals post: the example card's three answers.
 * Each one resumes the same pause with its own payload, and the resumed run
 * reports what the graph actually did. The edit field starts at the drafted
 * amount, as the example's card does, and reads 25 once Edit and approve
 * sends it.
 */
export function RefundPathsFigure() {
  const [chosen, setChosen] = useState<PathId | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const reset = useRef(false);
  const path = s.paths.find((item) => item.id === chosen);

  // Answering removes the buttons, so focus moves to the result; starting
  // over removes the result, so focus returns to the first answer.
  useEffect(() => {
    if (chosen) result.current?.focus();
    else if (reset.current) again.current?.focus();
    reset.current = false;
  }, [chosen]);

  return (
    <Figure
      number={2}
      width="text"
      caption="Each answer resumes the same pause with its own payload. The success message comes from the resumed run, not from the button."
    >
      <div className="blog-refund">
        <RefundCard>
          <p className="blog-refund-edit">
            <span>{s.card.editLabel}</span>
            <span className="blog-refund-edit-value">{chosen === 'edit' ? s.card.edited : s.card.drafted}</span>
          </p>
          {path ? (
            <p className="blog-refund-record">{path.record}</p>
          ) : (
            <div className="blog-refund-actions" role="group" aria-label={s.card.title}>
              {s.paths.map((item, index) => (
                <button
                  key={item.id}
                  ref={index === 0 ? again : undefined}
                  type="button"
                  data-mdx-chrome
                  className={index === 0 ? 'blog-refund-primary' : 'blog-refund-secondary'}
                  onClick={() => setChosen(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </RefundCard>
        {path ? (
          <div ref={result} tabIndex={-1} className="blog-refund-result">
            <dl>
              <div>
                <dt>Sent</dt>
                <dd>
                  <code>{path.payload}</code>
                </dd>
              </div>
              <div>
                <dt>The resumed run says</dt>
                <dd>
                  <InlineCode text={path.receipt} />
                </dd>
              </div>
            </dl>
            <button
              type="button"
              data-mdx-chrome
              className="blog-stale-reset"
              onClick={() => {
                reset.current = true;
                setChosen(null);
              }}
            >
              Try another answer
            </button>
          </div>
        ) : null}
      </div>
    </Figure>
  );
}
