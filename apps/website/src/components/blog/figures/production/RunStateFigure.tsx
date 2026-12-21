'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { productionScenario as s } from './scenario';

const LAST = s.steps.length - 1;

/**
 * Figure 1 of the production patterns post: one run of the backup cleanup,
 * event by event, with what the agent's signals hold after each one. It
 * opens on the last event, where the run has paused for approval.
 */
export function RunStateFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.steps.length, undefined, LAST);
  const step = s.steps[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Read the run as state, not text. When the run finishes, status() goes back to idle while the agent is still waiting on you."
    >
      <div className="blog-runstate">
        <div className="blog-runstate-events">
          <p id={label} className="blog-runstate-heading">
            Events, in order
          </p>
          <div className="blog-runstate-list" role="radiogroup" aria-labelledby={label}>
            {s.steps.map((item, index) => (
              <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
                <span className="blog-runstate-index" aria-hidden="true">
                  {index + 1}
                </span>
                <code>{item.event}</code>
              </button>
            ))}
          </div>
        </div>
        <div className="blog-runstate-state">
          <p className="blog-runstate-heading">What the agent holds</p>
          <dl className="blog-runstate-fields">
            <div data-changed={step.status === 'idle' ? '' : undefined}>
              <dt>
                <code>status()</code>
              </dt>
              <dd>
                <code>{`'${step.status}'`}</code>
              </dd>
            </div>
            <div>
              <dt>
                <code>messages()</code>
              </dt>
              <dd>{step.messages}</dd>
            </div>
            <div>
              <dt>
                <code>toolCalls()</code>
              </dt>
              <dd>{step.toolCalls}</dd>
            </div>
            <div>
              <dt>
                <code>interrupts()</code>
              </dt>
              <dd>{step.interrupts}</dd>
            </div>
          </dl>
          <p className="blog-runstate-heading">On screen</p>
          <p className="blog-runstate-screen" aria-live="polite">
            {step.screen}
          </p>
        </div>
      </div>
    </Figure>
  );
}
