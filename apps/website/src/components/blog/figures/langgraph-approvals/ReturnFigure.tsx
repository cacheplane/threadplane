'use client';
import { InlineCode } from '../ask-a-human/inline-code';
import { ChatRows } from '../ChatRows';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { approvalsScenario as s } from './scenario';

/**
 * Figure 2 of the LangGraph approvals post: four ways back to one paused
 * refund, from recorded runs. Opens on the late decline.
 */
export function ReturnFigure() {
  const { selected, radioProps } = useRadioGroup(s.returns.length, undefined, s.opens);
  const current = s.returns[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The pause belongs to the thread on the server, not to the page. What you see depends on finding that thread, and on who answered first."
    >
      <div className="blog-rt">
        <div className="blog-rt-choices" role="radiogroup" aria-label="How you come back">
          {s.returns.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-rt-panes">
          <section className="blog-stream-pane" aria-label="On the page">
            <p className="blog-stream-heading">On the page</p>
            <div className="blog-chat blog-stream-chat">
              {current.rows.length ? <ChatRows rows={current.rows} /> : <p className="blog-return-empty">{s.empty}</p>}
              {current.card ? (
                <div className="blog-chat-decision">
                  <p className="blog-chat-decision-title">{s.card.title}</p>
                  <p>{s.card.body}</p>
                  <p className="blog-return-actions">
                    <span>{s.card.approve}</span>
                    <span>{s.card.decline}</span>
                  </p>
                </div>
              ) : null}
            </div>
          </section>
          <section className="blog-rt-pane" aria-label="On the server">
            <p className="blog-rt-label">On the server</p>
            <div className="blog-rt-result" role="status">
              <p className="blog-return-server">
                <InlineCode text={current.server} />
              </p>
              <p>
                <InlineCode text={current.verdict} />
              </p>
            </div>
          </section>
        </div>
      </div>
    </Figure>
  );
}
