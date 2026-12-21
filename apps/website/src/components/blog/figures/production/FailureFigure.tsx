'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { productionScenario as s } from './scenario';

/**
 * Figure 2 of the production patterns post: seven ways a run ends badly, and
 * what the AG-UI session reports for each.
 */
export function FailureFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.failures.length);
  const failure = s.failures[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The session answers each of seven failures differently. It only offers a retry when the backend reported the failure itself, or closed the stream before sending anything."
    >
      <div className="blog-failure">
        <p id={label} className="blog-visually-hidden">
          What went wrong
        </p>
        <div className="blog-reward-options" role="radiogroup" aria-labelledby={label}>
          {s.failures.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-failure-result" aria-live="polite">
          <dl className="blog-runstate-fields">
            <div>
              <dt>
                <code>submit()</code> resolves
              </dt>
              <dd>
                <code>{`'${failure.outcome}'`}</code>
              </dd>
            </div>
            <div>
              <dt>
                <code>error()?.kind</code>
              </dt>
              <dd>{failure.kind === null ? 'no error' : <code>{`'${failure.kind}'`}</code>}</dd>
            </div>
            <div>
              <dt>
                <code>retryable</code>, <code>recovery</code>
              </dt>
              <dd>
                {failure.retryable === null ? (
                  'no error'
                ) : (
                  <code>{`${failure.retryable}, '${failure.recovery}'`}</code>
                )}
              </dd>
            </div>
            <div>
              <dt>Kept in the transcript</dt>
              <dd>{failure.kept}</dd>
            </div>
          </dl>
          <div className="blog-failure-screen">
            <p className="blog-runstate-heading">
              <code>&lt;chat-error&gt;</code> shows
            </p>
            {failure.message ? (
              <div className="blog-failure-error">
                <p>{failure.message}</p>
                {failure.detail ? <p className="blog-failure-detail">{failure.detail}</p> : null}
                {failure.retryable ? (
                  <span className="blog-failure-button" aria-hidden="true">
                    Retry response
                  </span>
                ) : null}
              </div>
            ) : null}
            <p className="blog-failure-offer">{failure.offer}</p>
          </div>
        </div>
      </div>
    </Figure>
  );
}
