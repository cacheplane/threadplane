'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { trajectoryScenario as s } from './scenario';

/**
 * Figure 1 of the trajectory-model post: one whole run, and three questions
 * about it. Pick a question to see the answer and the step it was read from.
 */
export function AskTheRunFigure() {
  const { selected, radioProps } = useRadioGroup(s.asked.length);
  const current = s.asked[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The user only sees the first and last steps. A trajectory model reads all four, and it can point at the one its answer came from."
    >
      <div className="blog-trajectory">
        <ol className="blog-trajectory-steps" aria-label="The trajectory">
          {s.steps.map((step) => {
            const quoted = current.evidence.includes(step.id);
            return (
              <li key={step.id} data-quoted={quoted ? '' : undefined}>
                <span className="blog-trajectory-who">
                  {step.who}
                  {step.shown ? null : <span className="blog-trajectory-tag">Not in the chat</span>}
                  {quoted ? <span className="blog-trajectory-tag" data-tone="quoted">Evidence</span> : null}
                </span>
                {step.shown ? <span>{step.text}</span> : <code>{step.text}</code>}
              </li>
            );
          })}
        </ol>
        <div className="blog-trajectory-ask">
          <div className="blog-code-result-cases" role="radiogroup" aria-label="Ask about this run">
            {s.asked.map((item, index) => (
              <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="blog-trajectory-answer" aria-live="polite">
            <p className="blog-trajectory-question">{current.text}</p>
            <p className="blog-trajectory-value">
              <span>{current.type}</span> <strong>{current.answer}</strong>
            </p>
            <p>{current.meaning}</p>
          </div>
        </div>
      </div>
    </Figure>
  );
}
