'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { release010Scenario } from './scenario';

const { failures } = release010Scenario;

/**
 * Figure 2 of the 0.1.0 release post: five failures, and what the release's
 * own `toAgentError` makes of each. The spec runs that function on them.
 */
export function FailureKindsFigure() {
  const { selected, radioProps } = useRadioGroup(failures.length);
  const failure = failures[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="Every failure reaches your template as one of a few kinds, with a flag that says whether trying again could work."
    >
      <div className="blog-failures">
        <div
          className="blog-failures-choices"
          role="radiogroup"
          aria-label="What goes wrong"
        >
          {failures.map((item, index) => (
            <button
              key={item.id}
              type="button"
              data-mdx-chrome
              {...radioProps(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-failures-panes">
          <section className="blog-failures-pane" aria-label="Thrown">
            <p className="blog-failures-pane-label">Thrown</p>
            <pre>
              <code>{failure.shown}</code>
            </pre>
          </section>
          <section
            className="blog-failures-pane"
            aria-label="toAgentError(thrown)"
          >
            <p className="blog-failures-pane-label">
              <code>toAgentError(thrown)</code>
            </p>
            <div role="status">
              <dl className="blog-failures-result">
                <div>
                  <dt>kind</dt>
                  <dd>
                    <code data-field="kind">{failure.kind}</code>
                  </dd>
                </div>
                <div>
                  <dt>retryable</dt>
                  <dd>
                    <code
                      data-field="retryable"
                      data-tone={failure.retryable ? 'ok' : 'warn'}
                    >
                      {failure.retryable ? 'true' : 'false'}
                    </code>
                  </dd>
                </div>
                <div>
                  <dt>message</dt>
                  <dd data-field="message">{failure.message}</dd>
                </div>
                <div>
                  <dt>Your UI</dt>
                  <dd data-field="ui">{failure.ui}</dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
      </div>
    </Figure>
  );
}
