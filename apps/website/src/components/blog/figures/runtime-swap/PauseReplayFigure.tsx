'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { runtimeSwapScenario } from './scenario';

const { runtimes, adapterStates } = runtimeSwapScenario;

/**
 * Figure 1 of the runtime-swap post: what each runtime put on the wire when
 * its agent paused for approval, and what the adapter did with it before and
 * after the fixes the measurement forced. Every event, request and reply is
 * from a transcript recorded on 2026-08-31.
 */
export function PauseReplayFigure() {
  const runtime = useRadioGroup(runtimes.length);
  const adapter = useRadioGroup(adapterStates.length);
  const current = runtimes[runtime.selected];
  const state = adapterStates[adapter.selected];
  const result = current.results[state.id];

  return (
    <Figure
      number={1}
      width="wide"
      caption="Each runtime paused the way the protocol allows. Before the fixes, two of the three pauses never reached the screen."
    >
      <div className="blog-rt">
        <div className="blog-rt-controls">
          <div className="blog-rt-choices" role="radiogroup" aria-label="Runtime">
            {runtimes.map((item, index) => (
              <button key={item.id} type="button" data-mdx-chrome {...runtime.radioProps(index)}>
                {item.name}
              </button>
            ))}
          </div>
          <div className="blog-rt-choices" role="radiogroup" aria-label="Adapter">
            {adapterStates.map((item, index) => (
              <button key={item.id} type="button" data-mdx-chrome {...adapter.radioProps(index)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="blog-rt-panes">
          <section className="blog-rt-pane" aria-label="What the runtime sent">
            <p className="blog-rt-label">What the runtime sent</p>
            <ol className="blog-rt-wire">
              {current.wire.map((row, index) => (
                <li key={index} data-pause={row.pause ? 'true' : undefined}>
                  <code>{row.type}</code>
                  {row.repeat ? <span className="blog-rt-repeat">{row.repeat}</span> : null}
                  {row.detail ? <span className="blog-rt-detail">{row.detail}</span> : null}
                  {row.pause ? <span className="blog-rt-tag">Pause signal</span> : null}
                </li>
              ))}
            </ol>
            <p className="blog-rt-source">
              <code>{current.fixture}</code>
            </p>
          </section>
          <section className="blog-rt-pane" aria-label="What the session did">
            <p className="blog-rt-label">What the session did</p>
            <div className="blog-rt-result" role="status">
              <p className="blog-visually-hidden">{current.name}</p>
              <p className="blog-rt-status" data-tone={result.tone}>
                {result.status}
              </p>
              <p>{result.detail}</p>
            </div>
            {result.evidence ? (
              <div className="blog-rt-evidence">
                <p className="blog-rt-label">{result.evidenceLabel}</p>
                <pre>
                  <code>{result.evidence}</code>
                </pre>
              </div>
            ) : null}
            <p className="blog-rt-source">
              {result.replayedThrough ? <span>{result.replayedThrough} </span> : null}
              <code>{result.fixture}</code>
            </p>
          </section>
        </div>
      </div>
    </Figure>
  );
}
