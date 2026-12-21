'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { InlineCode } from './inline-code';
import { askScenario as s, type Outcome } from './scenario';

const TONE: Record<Outcome, 'ok' | 'warn' | 'stop' | 'neutral'> = {
  Runs: 'ok',
  'Asks first': 'warn',
  Refused: 'stop',
  'Back to the model': 'neutral',
};

/** The case the figure opens on, which is also the no-JavaScript reading. */
const INITIAL = s.questionCases.findIndex((item) => item.id === 'delete');

/**
 * Figure 1 of the ask-a-human post: the three questions applied to the backup
 * cleanup's real calls. Pick a call and see which question fires and what the
 * demo's code does about it.
 */
export function ThreeQuestionsFigure() {
  const { selected, radioProps } = useRadioGroup(s.questionCases.length, undefined, INITIAL);
  const current = s.questionCases[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Pick something the agent does during the cleanup. Only one call asks first; the rest run, get refused or go back to the model."
    >
      <div className="blog-questions">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="What the agent does">
          {s.questionCases.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-questions-panel">
          <p className="blog-questions-call">
            <code>{current.call}</code>
          </p>
          <ol className="blog-questions-list" aria-label="The three questions">
            {s.questions.map((question) => {
              const fires = current.fires === question.id;
              return (
                <li key={question.id} data-fires={fires ? '' : undefined}>
                  <span className="blog-questions-mark" aria-hidden="true">
                    {fires ? '!' : ''}
                  </span>
                  <span>{question.text}</span>
                  {fires ? <span className="blog-questions-flag">This one</span> : null}
                </li>
              );
            })}
          </ol>
          <div className="blog-questions-verdict" aria-live="polite">
            <p className="blog-questions-outcome" data-tone={TONE[current.outcome]}>
              {current.outcome}
            </p>
            <p className="blog-questions-why">
              <InlineCode text={current.why} />
            </p>
          </div>
          <div className="blog-questions-returns">
            <p className="blog-questions-returns-label">{current.returnsLabel}</p>
            <code>{current.returns}</code>
          </div>
        </div>
      </div>
    </Figure>
  );
}
