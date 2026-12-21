'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { release030Scenario } from './scenario';

const { endings } = release030Scenario;

const READS = [
  { key: 'status', label: 'agent.status()' },
  { key: 'error', label: 'agent.error()' },
  { key: 'outcome', label: 'message.delivery.outcome' },
  { key: 'usage', label: 'agent.usage()' },
] as const;

/**
 * Figure 1 of the 0.3.0 release post: the last event of an AG-UI 1.0 run,
 * and what the adapter at v0.3.0 sets from it. Values come from the
 * adapter's reducer and its own spec fixtures.
 */
export function RunEndingsFigure() {
  const { selected, radioProps } = useRadioGroup(endings.length, undefined, 1);
  const ending = endings[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="A cancelled run finishes without an error. Of these four endings, only RUN_ERROR puts the agent in its error state."
    >
      <div className="blog-endings">
        <div
          className="blog-endings-choices"
          role="radiogroup"
          aria-label="How the run ends"
        >
          {endings.map((item, index) => (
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
        <div className="blog-endings-panes">
          <section className="blog-endings-pane" aria-label="The last event">
            <p className="blog-endings-pane-label">The last event</p>
            <pre>
              <code>{JSON.stringify(ending.event, null, 2)}</code>
            </pre>
          </section>
          <section
            className="blog-endings-pane"
            aria-label="What your component reads"
          >
            <p className="blog-endings-pane-label">What your component reads</p>
            <dl className="blog-endings-reads">
              {READS.map(({ key, label }) => (
                <div key={key} data-read={key}>
                  <dt>
                    <code>{label}</code>
                  </dt>
                  <dd>
                    <code
                      data-tone={ending[key] === 'undefined' ? 'quiet' : 'set'}
                    >
                      {ending[key]}
                    </code>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <p className="blog-visually-hidden" role="status">
          {ending.announcement}
        </p>
      </div>
    </Figure>
  );
}
