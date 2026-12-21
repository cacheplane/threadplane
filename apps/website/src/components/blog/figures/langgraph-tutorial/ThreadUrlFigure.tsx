'use client';
import { Figure } from '../Figure';
import { StepperControls, useStepper } from '../Stepper';
import { langGraphScenario as s } from './scenario';

const { steps } = s;

/** Selecting a sidebar row: the move that shows the signal, URL and chat together. */
const SELECT = steps.findIndex((step) => step.event === 'select');

/**
 * Figure 1 of the LangGraph tutorial: the app's moves, one at a time, with
 * the address bar, the signal, the sidebar and the chat after each. Opens on
 * selecting the first conversation, which is also the reading without
 * JavaScript.
 */
export function ThreadUrlFigure() {
  const stepper = useStepper(steps.length, 900, SELECT);
  const current = steps[stepper.step];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Every move in the app sets one signal, and the URL follows it. A sketch: the IDs, titles and replies are made up, but each step is what the app you just built does."
    >
      <div className="blog-threads">
        <ol
          className="blog-stream-events blog-threads-moves"
          aria-label="Moves"
        >
          {steps.map((item, index) => (
            <li
              key={index}
              data-state={
                index < stepper.step
                  ? 'past'
                  : index === stepper.step
                  ? 'current'
                  : 'next'
              }
              aria-current={index === stepper.step ? 'step' : undefined}
            >
              <span className="blog-threads-move">{item.action}</span>
            </li>
          ))}
        </ol>
        <section
          className="blog-threads-app"
          aria-label="The app after this move"
        >
          <p className="blog-threads-url">
            <span className="blog-threads-origin">{s.origin}</span>
            <span>{current.url}</span>
          </p>
          <p className="blog-stream-status">
            <code>activeThread()</code>
            <code>{current.active === null ? 'null' : current.active}</code>
          </p>
          <div className="blog-threads-panes">
            <div
              className="blog-threads-sidebar"
              role="group"
              aria-label="Sidebar"
            >
              <p className="blog-stream-heading">Recent</p>
              {current.rows.length === 0 ? (
                <p className="blog-threads-empty">{s.emptyLabel}</p>
              ) : (
                <ul>
                  {current.rows.map((row) => (
                    <li
                      key={row.id}
                      aria-current={
                        row.id === current.active ? 'true' : undefined
                      }
                    >
                      {row.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div
              className="blog-chat blog-threads-chat"
              role="group"
              aria-label="Chat"
            >
              {current.chat.length === 0 ? (
                <p className="blog-threads-empty">New conversation</p>
              ) : (
                <ol className="blog-chat-log">
                  {current.chat.map((turn, index) => (
                    <li
                      key={index}
                      className="blog-chat-turn"
                      data-role={turn.role}
                      data-busy={
                        current.status === 'running' &&
                        turn.role === 'assistant'
                          ? ''
                          : undefined
                      }
                    >
                      <span className="blog-chat-speaker">
                        {turn.role === 'user' ? 'Me' : 'Assistant'}
                      </span>
                      <p className="blog-chat-text">{turn.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
          <p className="blog-threads-detail">{current.detail}</p>
        </section>
        <StepperControls
          stepper={stepper}
          nextLabel="Next move"
          announce={
            <>
              {current.action}
              <span className="blog-visually-hidden">{current.detail}</span>
            </>
          }
        />
      </div>
    </Figure>
  );
}
