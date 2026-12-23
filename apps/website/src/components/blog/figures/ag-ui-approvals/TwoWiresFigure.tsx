'use client';
import { InlineCode } from '../ask-a-human/inline-code';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { agUiApprovalsScenario as s } from './scenario';

/**
 * Figure 1 of the AG-UI approvals post: one graph behind two endpoints. The
 * pause and the answer travel differently, and the decision inside is the same.
 */
export function TwoWiresFigure() {
  const { selected, radioProps } = useRadioGroup(s.answers.length);
  const answer = s.answers[selected].id;

  return (
    <Figure
      number={1}
      width="wide"
      caption="One graph, two endpoints. The envelope changes in both directions, and the decision inside it doesn’t."
    >
      <div className="blog-rt">
        <div className="blog-rt-choices" role="radiogroup" aria-label="Your answer">
          {s.answers.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-rt-panes">
          {s.wires.map((wire) => (
            <section key={wire.id} className="blog-rt-pane" aria-label={wire.path}>
              <p className="blog-wires-path">
                <code>{wire.path}</code>
              </p>
              <div className="blog-rt-evidence">
                <p className="blog-rt-label">The pause arrives as</p>
                <pre>
                  <code>{wire.pause}</code>
                </pre>
              </div>
              <div className="blog-rt-evidence">
                <p className="blog-rt-label">The answer goes back as</p>
                <pre>
                  <code>{wire.answers[answer]}</code>
                </pre>
              </div>
            </section>
          ))}
        </div>
        <p className="blog-wires-receipt" role="status">
          <span className="blog-rt-label">Both servers reply</span>
          <span>
            <InlineCode text={s.receipts[answer]} />
          </span>
        </p>
      </div>
    </Figure>
  );
}
