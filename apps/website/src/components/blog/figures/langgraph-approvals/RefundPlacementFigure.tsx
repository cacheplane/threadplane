'use client';
import { InlineCode } from '../ask-a-human/inline-code';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { approvalsScenario as s } from './scenario';

/**
 * Figure 1 of the LangGraph approvals post: where the call that moves money
 * sits, and how many refunds each graph really issues.
 */
export function RefundPlacementFigure() {
  const { selected, radioProps } = useRadioGroup(s.placements.length);
  const placement = s.placements[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Resuming runs the paused node again from its first line. Only a refund in the next node goes out once after a yes and never after a no."
    >
      <div className="blog-rt">
        <div className="blog-rt-choices" role="radiogroup" aria-label="Where the refund happens">
          {s.placements.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-rt-panes">
          <section className="blog-rt-pane" aria-label="The graph">
            <p className="blog-rt-label">The graph</p>
            <pre className="blog-placement-code">
              <code>
                {placement.code.map((line, index) => (
                  <span key={index} data-refund={line.refund ? '' : undefined}>
                    {line.text || ' '}
                  </span>
                ))}
              </code>
            </pre>
          </section>
          <section className="blog-rt-pane" aria-label="Refunds issued">
            <p className="blog-rt-label">Refunds issued</p>
            <div className="blog-placement-result" role="status">
              <dl>
                {s.outcomes.map((outcome, index) => (
                  <div key={outcome}>
                    <dt>{outcome}</dt>
                    <dd data-tone={placement.refunds[index] === s.wanted[index] ? 'ok' : 'warn'}>
                      {s.counts[placement.refunds[index]]}
                    </dd>
                  </div>
                ))}
              </dl>
              <p>
                <InlineCode text={placement.verdict} />
              </p>
            </div>
          </section>
        </div>
      </div>
    </Figure>
  );
}
