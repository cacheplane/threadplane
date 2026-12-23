'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { subgraphsScenario as s } from './scenario';

/**
 * Figure 2 of the subgraphs post: how the LangGraph session relates a child
 * streaming under `tools:<task id>` to the tool call that started it.
 */
export function AttributionFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.attributions.length);
  const a = s.attributions[selected];
  const calls = s.calls.slice(0, a.calls);

  return (
    <Figure
      number={2}
      width="wide"
      caption="A child is related to its tool call by what the graph announces, then by its task text, and last by the only call still open. With nothing to go on, it stays unrelated."
    >
      <div className="blog-attribution">
        <p id={label} className="blog-visually-hidden">
          What the session knows
        </p>
        <div className="blog-reward-options" role="radiogroup" aria-labelledby={label}>
          {s.attributions.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-attribution-board">
          <ul className="blog-attribution-calls" aria-label="Tool calls in flight">
            {calls.map((call) => (
              <li key={call.id} data-related={a.relatedTo === call.id ? '' : undefined}>
                <code>{call.id}</code>
                <span className="blog-attribution-type">{call.type}</span>
                <span>{call.description}</span>
              </li>
            ))}
          </ul>
          <div className="blog-attribution-child">
            <code>{s.toolNamespace}</code>
            {a.chip ? <span className="blog-attribution-chip">{a.chip}</span> : null}
          </div>
        </div>
        <div className="blog-attribution-result" aria-live="polite">
          <p className="blog-runstate-heading">The child’s card</p>
          <p className="blog-attribution-card" data-related={a.relatedTo ? '' : undefined}>
            {a.card}
          </p>
          <p className="blog-attribution-why">{a.why}</p>
        </div>
      </div>
    </Figure>
  );
}
