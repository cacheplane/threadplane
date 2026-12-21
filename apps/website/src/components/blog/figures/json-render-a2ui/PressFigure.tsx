'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { contractsScenario } from './scenario';

const { jsonRender, a2ui } = contractsScenario.press;

const CHOICES = [
  {
    label: 'json-render',
    data: jsonRender,
    declared: JSON.stringify(jsonRender.element, null, 2),
    goesTo: 'A press goes to your saveTrip handler, in the browser.',
    sentLabel: 'Your handler is called with',
    sent: jsonRender.handlerCall,
  },
  {
    label: 'A2UI',
    data: a2ui,
    declared: JSON.stringify(a2ui.element, null, 2),
    goesTo: 'A press goes back to the agent, as the next message.',
    sentLabel: 'The agent receives',
    sent: JSON.stringify(a2ui.message, null, 2),
  },
] as const;

/**
 * Figure 2 of the json-render vs A2UI post: a button from each contract's
 * example, and where its press goes.
 */
export function PressFigure() {
  const { selected, radioProps } = useRadioGroup(CHOICES.length);
  const choice = CHOICES[selected];
  const [presses, setPresses] = useState(0);
  const result = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  // A new contract starts unpressed.
  useEffect(() => setPresses(0), [selected]);
  useEffect(() => {
    if (presses > 0 && moveFocus.current) {
      moveFocus.current = false;
      result.current?.focus();
    }
  }, [presses]);

  return (
    <Figure
      number={2}
      width="wide"
      caption="A json-render press runs your handler. An A2UI press goes back to the agent, which decides what happens next."
    >
      <div className="blog-chart">
        <div
          className="blog-chart-choices"
          role="radiogroup"
          aria-label="Contract"
        >
          {CHOICES.map((item, index) => (
            <button
              key={item.label}
              type="button"
              data-mdx-chrome
              {...radioProps(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-chart-panes">
          <section
            className="blog-chart-pane blog-chart-sent"
            aria-label="The button, as declared"
          >
            <p className="blog-chart-pane-label">The button, as declared</p>
            <p className="blog-wire-block-label">{choice.data.source}</p>
            <pre>
              <code>{choice.declared}</code>
            </pre>
          </section>
          <section
            className="blog-chart-pane blog-press"
            aria-label="What a press does"
          >
            <p className="blog-chart-pane-label">What a press does</p>
            <p className="blog-press-goes">{choice.goesTo}</p>
            <button
              type="button"
              className="blog-press-button"
              data-mdx-chrome
              onClick={() => {
                moveFocus.current = true;
                setPresses((count) => count + 1);
              }}
            >
              {choice.data.buttonLabel}
            </button>
            {presses > 0 ? (
              <div
                key={presses}
                ref={result}
                className="blog-press-result"
                role="group"
                tabIndex={-1}
                aria-label={choice.data.announcement}
              >
                <p className="blog-wire-block-label">{choice.sentLabel}</p>
                <pre className="blog-press-sent">
                  <code>{choice.sent}</code>
                </pre>
                <ol className="blog-press-steps">
                  {choice.data.outcome.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="blog-press-hint">
                Press it to see what crosses the wire.
              </p>
            )}
          </section>
        </div>
      </div>
    </Figure>
  );
}
