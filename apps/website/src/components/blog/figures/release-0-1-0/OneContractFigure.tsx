'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { release010Scenario } from './scenario';

const { adapters, chatImport, component, contract } = release010Scenario;

/**
 * Figure 1 of the 0.1.0 release post: the tag's adapter guide, as two files.
 * Switch the backend and the adapter imports and providers change; the
 * component body keeps binding the same `Agent` contract.
 */
export function OneContractFigure() {
  const { selected, radioProps } = useRadioGroup(adapters.length);
  const adapter = adapters[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Switch the backend and the adapter imports and providers change. The component body is unchanged."
    >
      <div className="blog-contract">
        <div
          className="blog-contract-choices"
          role="radiogroup"
          aria-label="Backend"
        >
          {adapters.map((item, index) => (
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
        <div className="blog-contract-files">
          <section
            className="blog-contract-file"
            aria-label="app.config.ts"
            data-changed="true"
          >
            <p className="blog-contract-file-name">
              <code>app.config.ts</code>
              <span className="blog-contract-tag">Changes</span>
            </p>
            <pre>
              <code>
                <span className="blog-contract-line" data-hl="true">
                  {adapter.configImport}
                </span>
                <span className="blog-contract-line">
                  {'export const appConfig: ApplicationConfig = {'}
                </span>
                <span className="blog-contract-line">{'  providers: ['}</span>
                {adapter.providers.map((line) => (
                  <span
                    key={line}
                    className="blog-contract-line"
                    data-hl="true"
                  >
                    {`    ${line}`}
                  </span>
                ))}
                <span className="blog-contract-line">{'  ],'}</span>
                <span className="blog-contract-line">{'};'}</span>
              </code>
            </pre>
          </section>
          <section
            className="blog-contract-file"
            aria-label="app.component.ts"
            data-changed="false"
          >
            <p className="blog-contract-file-name">
              <code>app.component.ts</code>
              <span className="blog-contract-tag">Body unchanged</span>
            </p>
            <pre>
              <code>
                <span className="blog-contract-line">{chatImport}</span>
                <span className="blog-contract-line" data-hl="true">
                  {adapter.componentImport}
                </span>
                <span className="blog-contract-line">{' '}</span>
                {component.map((line) => (
                  <span key={line} className="blog-contract-line">
                    {line}
                  </span>
                ))}
              </code>
            </pre>
          </section>
        </div>
        <dl className="blog-contract-members">
          <div>
            <dt>Signals</dt>
            <dd>
              {contract.signals.map((name) => (
                <code key={name}>{name}</code>
              ))}
            </dd>
          </div>
          <div>
            <dt>Methods</dt>
            <dd>
              {contract.methods.map((name) => (
                <code key={name}>{name}</code>
              ))}
            </dd>
          </div>
          <div>
            <dt>Events</dt>
            <dd>
              <code>{contract.stream}</code>
            </dd>
          </div>
        </dl>
        <p className="blog-visually-hidden" role="status">
          {adapter.announcement}
        </p>
      </div>
    </Figure>
  );
}
