'use client';
import { Fragment } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { runtimeChangesScenario } from './scenario';

const { adapters, component, componentLabel } = runtimeChangesScenario;

/** Code as numbered lines, with the given lines marked as changed. */
function Lines({ code, changed }: { code: string; changed: readonly number[] }) {
  return (
    <pre>
      <code>
        {code.split('\n').map((line, index) => (
          <Fragment key={index}>
            <span className="blog-rt-line" data-changed={changed.includes(index + 1) ? 'true' : undefined}>
              {line}
            </span>
            {'\n'}
          </Fragment>
        ))}
      </code>
    </pre>
  );
}

/**
 * Figure 1 of the "what changes when the runtime changes" post: the Angular
 * app's session factory for each adapter beside the component that uses it.
 * The factory's import and options change; the component doesn't.
 */
export function SessionSwapFigure() {
  const { selected, radioProps } = useRadioGroup(adapters.length);
  const adapter = adapters[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Switch the adapter and only the session factory changes. The component that renders the chat is the same file."
    >
      <div className="blog-rt">
        <div className="blog-rt-choices" role="radiogroup" aria-label="Adapter">
          {adapters.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-rt-panes" data-stack="true">
          <section className="blog-rt-pane blog-rt-code" aria-label="app.config.ts">
            <p className="blog-rt-label">
              <code>app.config.ts</code>
              <span className="blog-rt-badge" data-tone="warn">
                {adapter.changedLabel}
              </span>
            </p>
            <Lines code={adapter.config} changed={adapter.changed} />
            <p className="blog-rt-backend">{adapter.backend}</p>
          </section>
          <section className="blog-rt-pane blog-rt-code" aria-label="app.component.ts">
            <p className="blog-rt-label">
              <code>app.component.ts</code>
              <span className="blog-rt-badge" data-tone="ok">
                {componentLabel}
              </span>
            </p>
            <Lines code={component} changed={[]} />
          </section>
        </div>
        <p className="blog-visually-hidden" role="status">
          {adapter.announcement}
        </p>
      </div>
    </Figure>
  );
}
