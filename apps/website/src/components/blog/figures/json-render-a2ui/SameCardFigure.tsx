'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { contractsScenario } from './scenario';

const { card, jsonRender, a2ui } = contractsScenario;

const CHOICES = [
  {
    label: 'json-render',
    blocks: [
      {
        label: 'The spec, from render_spec',
        code: JSON.stringify(jsonRender.spec, null, 2),
      },
      {
        label: 'The values, from the agent’s state',
        code: JSON.stringify(jsonRender.state, null, 2),
      },
    ],
    facts: jsonRender.facts,
    announcement:
      'Showing the card as a json-render spec and the state it binds to.',
  },
  {
    label: 'A2UI',
    blocks: a2ui.messages.map((message, index) => ({
      label: a2ui.messageLabels[index],
      code: JSON.stringify(message, null, 2),
    })),
    facts: a2ui.facts,
    announcement: 'Showing the card as three A2UI messages for one surface.',
  },
] as const;

/**
 * Figure 1 of the json-render vs A2UI post: the dashboard example's on-time
 * card written in each contract, beside the card both of them draw.
 */
export function SameCardFigure() {
  const { selected, radioProps } = useRadioGroup(CHOICES.length);
  const choice = CHOICES[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The same card in both contracts. What changes is who owns the words it’s written in and where its numbers live."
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
            aria-label="What arrives"
          >
            <p className="blog-chart-pane-label">What arrives</p>
            {choice.blocks.map((block) => (
              <div key={block.label} className="blog-wire-block">
                <p className="blog-wire-block-label">{block.label}</p>
                <pre>
                  <code>{block.code}</code>
                </pre>
              </div>
            ))}
          </section>
          <section
            className="blog-chart-pane blog-chart-drawn"
            aria-label="What renders"
          >
            <p className="blog-chart-pane-label">What renders</p>
            <div className="blog-chart-stat">
              <p className="blog-chart-stat-label">{card.label}</p>
              <p className="blog-chart-stat-value">{card.value}</p>
              <p className="blog-chart-stat-delta">{card.delta}</p>
            </div>
            <dl className="blog-wire-facts">
              <dt>Vocabulary</dt>
              <dd>{choice.facts.vocabulary}</dd>
              <dt>Checked</dt>
              <dd>{choice.facts.checked}</dd>
              <dt>Values</dt>
              <dd>{choice.facts.values}</dd>
            </dl>
          </section>
        </div>
        <p className="blog-visually-hidden" role="status">
          {choice.announcement}
        </p>
      </div>
    </Figure>
  );
}
