'use client';
import { Figure } from '../Figure';
import { StepperControls, useStepper } from '../Stepper';
import { useRadioGroup } from '../use-radio-group';
import { strandsScenario, type StreamItem } from './scenario';

const { streams } = strandsScenario;

function Item({ item }: { item: StreamItem }) {
  if (item.kind === 'tool') {
    return (
      <li
        className="blog-chat-turn"
        data-role="event"
        data-busy={item.status === 'running' ? '' : undefined}
      >
        <p className="blog-chat-text blog-stream-tool">
          <code>{item.name}</code>
          <span className="blog-stream-args">{item.args}</span>
          {item.result === undefined ? null : (
            <code className="blog-stream-result">{item.result}</code>
          )}
        </p>
      </li>
    );
  }
  return (
    <li className="blog-chat-turn" data-role={item.kind}>
      <span className="blog-chat-speaker">
        {item.kind === 'user' ? 'Me' : 'Assistant'}
      </span>
      <p className="blog-chat-text">{item.text}</p>
    </li>
  );
}

/** The stream from this tutorial's own server, which the figure opens on. */
const TOOL = streams.findIndex((stream) => stream.id === 'tool');

/**
 * Figure 1 of the Strands tutorial: one turn's AG-UI events beside what the
 * Angular agent holds after each. Opens on the last event of this tutorial's
 * word_count stream, which is also the reading without JavaScript.
 */
export function StrandsStreamFigure() {
  // Both streams have the same number of steps (scenario.spec.ts checks it),
  // so one stepper serves both; a switch opens the other on its last event.
  const stepper = useStepper(streams[0].steps.length);
  const { selected, radioProps } = useRadioGroup(
    streams.length,
    (index) => stepper.reset(streams[index].steps.length - 1),
    TOOL
  );
  const stream = streams[selected];
  const step = Math.min(stepper.step, stream.steps.length - 1);
  const current = stream.steps[step];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Each event the bridge sends is one small change to the Angular agent. Step through the word_count call from this tutorial’s server, or a recorded Strands reply."
    >
      <div className="blog-stream">
        <div
          className="blog-code-result-cases"
          role="radiogroup"
          aria-label="Stream"
        >
          {streams.map((item, index) => (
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
        <div className="blog-stream-panes">
          <section
            className="blog-stream-pane"
            aria-label="Events from the server"
          >
            <p className="blog-stream-heading">Events from the server</p>
            <ol className="blog-stream-events">
              {stream.steps.map((item, index) => (
                <li
                  key={index}
                  data-state={
                    index < step ? 'past' : index === step ? 'current' : 'next'
                  }
                  aria-current={index === step ? 'step' : undefined}
                >
                  <code>{item.event}</code>
                  {item.detail ? (
                    <span className="blog-stream-detail">{item.detail}</span>
                  ) : null}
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
              <ol className="blog-chat-log">
                {current.items.map((item, index) => (
                  <Item key={index} item={item} />
                ))}
              </ol>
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
