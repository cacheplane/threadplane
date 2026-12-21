'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { runtimeRequiredScenario } from './scenario';

const { setups } = runtimeRequiredScenario;

/**
 * Figure 2 of the "why do agent UI libraries require a runtime" post: the
 * LangGraph session three ways, and what each hop of the request carries.
 * Only the first sends nothing a protected deployment will accept.
 */
export function CredentialHopFigure() {
  const { selected, radioProps } = useRadioGroup(setups.length, undefined, 1);
  const setup = setups[selected];
  const last = setup.hops[setup.hops.length - 1];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The browser never holds the deployment key. Your route adds it, or each user brings a token of their own."
    >
      <div className="blog-rt">
        <div className="blog-rt-choices" role="radiogroup" aria-label="How the browser reaches the deployment">
          {setups.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-rt-panes" data-stack="true">
          <section className="blog-rt-pane blog-rt-code" aria-label="The session">
            <p className="blog-rt-label">The session</p>
            <pre>
              <code>{setup.code}</code>
            </pre>
          </section>
          <section className="blog-rt-pane" aria-label="The request">
            <p className="blog-rt-label">The request</p>
            <ol className="blog-rt-hops">
              {setup.hops.map((hop, index) => (
                <li key={index} data-tone={hop.tone}>
                  <span className="blog-rt-hop-from">{hop.from}</span>
                  <span className="blog-rt-hop-line">{hop.line}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <p className="blog-visually-hidden" role="status">
          {last.line}
        </p>
      </div>
    </Figure>
  );
}
