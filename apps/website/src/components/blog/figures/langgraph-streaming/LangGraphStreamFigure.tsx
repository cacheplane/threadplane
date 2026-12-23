'use client';
import { ChatRows } from '../ChatRows';
import { Figure } from '../Figure';
import { StepperControls, useStepper } from '../Stepper';
import { streamingScenario as s } from './scenario';

/**
 * Figure 1 of the LangGraph streaming post: a recorded run, event by event,
 * beside what the Angular agent holds after each. Opens on the last event.
 */
export function LangGraphStreamFigure() {
  const stepper = useStepper(s.steps.length);
  const current = s.steps[stepper.step];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Six chunks arrive, and the chat still holds two messages. The reply is one message that keeps changing, and status() stays running after its last word."
    >
      <div className="blog-stream">
        <div className="blog-stream-panes">
          <section className="blog-stream-pane" aria-label="Events from LangGraph">
            <p className="blog-stream-heading">Events from LangGraph</p>
            <ol className="blog-stream-events">
              {s.steps.map((item, index) => (
                <li
                  key={index}
                  data-state={index < stepper.step ? 'past' : index === stepper.step ? 'current' : 'next'}
                  aria-current={index === stepper.step ? 'step' : undefined}
                >
                  <code>{item.event}</code>
                  {item.detail ? <span className="blog-stream-detail">{item.detail}</span> : null}
                </li>
              ))}
            </ol>
          </section>
          <section className="blog-stream-pane" aria-label="What Angular sees">
            <p className="blog-stream-heading">What Angular sees</p>
            <div className="blog-chat blog-stream-chat">
              <p className="blog-stream-status">
                <code>agent.status()</code>
                <code data-status={current.status}>{current.status}</code>
              </p>
              <p className="blog-stream-status">
                <code>agent.messages().length</code>
                <code>{current.rows.length}</code>
              </p>
              <ChatRows rows={current.rows} />
            </div>
          </section>
        </div>
        <StepperControls
          stepper={stepper}
          nextLabel="Next event"
          announce={
            <>
              <code>{current.event}</code>
              <span className="blog-visually-hidden">{current.detail}</span>
            </>
          }
        />
      </div>
    </Figure>
  );
}
