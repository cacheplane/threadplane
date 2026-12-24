'use client';
import { Figure } from '../Figure';
import { InlineCode } from '../ask-a-human/inline-code';
import { useRadioGroup } from '../use-radio-group';
import { refundScenario as s } from './scenario';

/** Opens on the dropped connection, the case the figure is about. */
const INITIAL = s.endings.findIndex((ending) => ending.id === 'dropped');

/**
 * Figure 3 of the React approvals post: what the example's screen says after
 * Issue refund, when the resumed run finishes and when its stream closes
 * before it does.
 */
export function UncertainOutcomeFigure() {
  const { selected, radioProps } = useRadioGroup(s.endings.length, undefined, INITIAL);
  const ending = s.endings[selected];

  return (
    <Figure
      number={3}
      width="text"
      caption="If the stream closes before the resumed run reports back, nobody knows whether the refund went through. The example says so and won’t send it again."
    >
      <div className="blog-ending">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="After Issue refund">
          {s.endings.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-ending-screen" aria-live="polite" data-ending={ending.id}>
          <p className="blog-refund-record">{s.paths[0].record}</p>
          {ending.transcript ? (
            <p className="blog-ending-row">
              <span className="blog-ending-speaker">Assistant</span>
              <span>
                <InlineCode text={ending.transcript} />
              </span>
            </p>
          ) : null}
          {ending.alert ? <p className="blog-ending-alert">{ending.alert}</p> : null}
          <dl className="blog-ending-facts">
            <div>
              <dt>Status</dt>
              <dd>{ending.status}</dd>
            </div>
            <div>
              <dt>Composer</dt>
              <dd>{ending.composer}</dd>
            </div>
          </dl>
        </div>
      </div>
    </Figure>
  );
}
