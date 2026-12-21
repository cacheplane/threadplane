'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { runtimeChangesScenario } from './scenario';

const { transports, backends } = runtimeChangesScenario.pause;

/**
 * Figure 2 of the "what changes when the runtime changes" post: how each kind
 * of AG-UI backend signals a pause, and whether the session answers it under
 * each `interruptTransport`.
 */
export function PauseTransportFigure() {
  const backend = useRadioGroup(backends.length);
  const transport = useRadioGroup(transports.length);
  const current = backends[backend.selected];
  const mode = transports[transport.selected];
  const result = current.results[mode.id];

  return (
    <Figure
      number={2}
      width="wide"
      caption="Behind the AG-UI bridge, LangGraph pauses with a notice the default transport won’t answer. One option fixes it."
    >
      <div className="blog-rt">
        <div className="blog-rt-controls">
          <div className="blog-rt-field">
            <p className="blog-rt-label" aria-hidden="true">
              Backend
            </p>
            <div className="blog-rt-choices" role="radiogroup" aria-label="Backend">
              {backends.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...backend.radioProps(index)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="blog-rt-field">
            <p className="blog-rt-label" aria-hidden="true">
              <code>interruptTransport</code>
            </p>
            <div className="blog-rt-choices" role="radiogroup" aria-label="interruptTransport">
              {transports.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...transport.radioProps(index)}>
                  <code>{item.label}</code>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="blog-rt-panes">
          <section className="blog-rt-pane" aria-label="The backend pauses with">
            <p className="blog-rt-label">The backend pauses with</p>
            <p className="blog-rt-signal">
              <code>{current.sends}</code>
            </p>
          </section>
          <section className="blog-rt-pane" aria-label="The session">
            <p className="blog-rt-label">The session</p>
            <div className="blog-rt-result" role="status">
              <p className="blog-rt-status" data-tone={result.tone}>
                {result.status}
              </p>
              <p>{result.detail}</p>
            </div>
            {result.resume ? (
              <div className="blog-rt-evidence">
                <p className="blog-rt-label">Approve sends</p>
                <pre>
                  <code>{result.resume}</code>
                </pre>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </Figure>
  );
}
