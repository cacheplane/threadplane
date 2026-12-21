'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { fixtureScenario as s } from './scenario';

/**
 * Figure 1 of the fixture replay post: the same two fixture entries in the
 * file's order and swapped, and what each request to the mock gets back.
 */
export function FixtureOrderFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.orders.length);
  const order = s.orders[selected].id;
  const entries = order === 'file' ? (['continuation', 'first'] as const) : (['first', 'continuation'] as const);

  return (
    <Figure
      number={1}
      width="wide"
      caption="Same two entries, same requests. Swap their order and the agent asks for the tool forever, because the first match wins."
    >
      <div className="blog-fixture">
        <p id={label} className="blog-visually-hidden">
          Entry order
        </p>
        <div className="blog-reward-options" role="radiogroup" aria-labelledby={label}>
          {s.orders.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <ol className="blog-fixture-entries" aria-label="Fixture entries, in file order">
          {entries.map((key) => (
            <li key={key}>
              <code>{s.entries[key].match}</code>
              <span>{s.entries[key].answers}</span>
            </li>
          ))}
        </ol>
        <div aria-live="polite" className="blog-fixture-rounds">
          <ol>
            {s.rounds[order].map((round, index) => (
              <li key={index} data-matched={round.matched}>
                <span className="blog-runstate-index" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="blog-fixture-request">{round.request}</span>
                <span className="blog-fixture-reply">{round.reply}</span>
              </li>
            ))}
          </ol>
          <p className="blog-fixture-outcome" data-order={order}>
            {s.outcomes[order]}
          </p>
        </div>
      </div>
    </Figure>
  );
}
