'use client';
import { useState } from 'react';
import { Figure } from '../Figure';
import { reactLangGraphScenario as s } from './scenario';

type Stage = 'ready' | 'running' | 'done';
type Entry = { source: 'Session' | 'Server'; text: string };

/**
 * Figure 2 of the React LangGraph post: one session owned by the app, a
 * message list that always watches it, and status headers that come and go.
 * Showing or hiding a header subscribes or releases; only Send starts a run.
 *
 * The buttons that do nothing in the current stage stay focusable with
 * aria-disabled, so focus never drops to the page. One status sentence says
 * what each action changed, the answer included; the facts and the event log
 * are not live regions, so each result is announced once.
 */
export function ObserverFigure() {
  const [stage, setStage] = useState<Stage>('ready');
  const [header, setHeader] = useState(true);
  const [second, setSecond] = useState(false);
  const [log, setLog] = useState<Entry[]>([]);
  const [status, setStatus] = useState<string>(s.status.initial);

  const running = stage === 'running';
  const label = running ? s.labels.running : s.labels.idle;
  const subscriptions = 1 + Number(header) + Number(second);
  const runs = stage === 'ready' ? 0 : 1;
  const add = (entry: Entry) => setLog((entries) => [...entries, entry]);

  const send = () => {
    if (stage !== 'ready') return;
    setStage('running');
    add({ source: 'Server', text: s.log.runStarted });
    setStatus(s.status.sent);
  };
  const finish = () => {
    if (!running) return;
    setStage('done');
    add({ source: 'Server', text: s.log.runFinished });
    setStatus(s.status.finished);
  };
  const toggleHeader = () => {
    add({ source: 'Session', text: header ? s.log.headerOff : s.log.headerOn });
    setStatus(header ? s.status.headerOff : running ? s.status.headerOnRunning : s.status.headerOn);
    setHeader(!header);
  };
  const toggleSecond = () => {
    add({ source: 'Session', text: second ? s.log.secondOff : s.log.secondOn });
    setStatus(second ? s.status.secondOff : running ? s.status.secondOnRunning : s.status.secondOn);
    setSecond(!second);
  };
  const reset = () => {
    setStage('ready');
    setHeader(true);
    setSecond(false);
    setLog([]);
    setStatus(s.status.reset);
  };

  const transcript = [
    ...s.history,
    ...(stage === 'ready' ? [] : [{ role: 'user', text: s.question }]),
    ...(stage === 'done' ? [{ role: 'assistant', text: s.answer }] : []),
  ];

  return (
    <Figure
      number={2}
      width="wide"
      caption="Hide the header while the answer is on its way. The run doesn’t notice: a header only subscribes and releases."
    >
      <div className="blog-observe">
        <div className="blog-observe-controls">
          <div className="blog-observe-buttons">
            <button
              type="button"
              data-mdx-chrome
              className="blog-observe-primary"
              aria-disabled={stage !== 'ready'}
              onClick={send}
            >
              {s.controls.send}
            </button>
            <button
              type="button"
              data-mdx-chrome
              className="blog-observe-secondary"
              aria-disabled={!running}
              onClick={finish}
            >
              {s.controls.finish}
            </button>
          </div>
          <div className="blog-observe-toggles">
            <label>
              <input type="checkbox" checked={header} onChange={toggleHeader} />
              {s.controls.header}
            </label>
            <label>
              <input type="checkbox" checked={second} onChange={toggleSecond} />
              {s.controls.second}
            </label>
          </div>
        </div>
        <p className="blog-observe-status" role="status">
          {status}
        </p>
        <div className="blog-observe-row">
          <section className="blog-observe-app" aria-label="App">
            {header ? (
              <p className="blog-observe-header" data-running={running ? '' : undefined}>
                {label}
              </p>
            ) : null}
            {second ? (
              <p className="blog-observe-header" data-running={running ? '' : undefined}>
                {label}
              </p>
            ) : null}
            <ol className="blog-observe-messages" aria-label="Messages">
              {transcript.map((line, index) => (
                <li key={index} data-role={line.role}>
                  {line.text}
                </li>
              ))}
            </ol>
          </section>
          <div className="blog-observe-side">
            <dl className="blog-observe-facts">
              <div>
                <dt>{s.facts.status}</dt>
                <dd>
                  <code>{running ? 'running' : 'idle'}</code>
                </dd>
              </div>
              <div>
                <dt>{s.facts.subscribers}</dt>
                <dd>{subscriptions}</dd>
              </div>
              <div>
                <dt>{s.facts.runs}</dt>
                <dd>{runs}</dd>
              </div>
            </dl>
            <ol className="blog-observe-log" aria-label="Events">
              {log.map((entry, index) => (
                <li key={index} data-source={entry.source}>
                  <span className="blog-observe-source">{entry.source}</span>
                  <code>{entry.text}</code>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="blog-observe-footer">
          <button type="button" data-mdx-chrome className="blog-observe-reset" onClick={reset}>
            {s.controls.reset}
          </button>
        </div>
      </div>
    </Figure>
  );
}
