'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { durableScenario as s } from './scenario';

/** Mid-run starts selected: the case where sending again would be the mistake. */
const INITIAL = s.cases.findIndex((item) => item.id === 'running');

/**
 * Figure 1 of the durable interfaces post: the trip planner's second
 * question, with the connection dropped at four points. Each shows what the
 * session reports, the one command it offers, and what the server saw.
 */
export function DropFigure() {
  const [done, setDone] = useState(false);
  const { selected, radioProps } = useRadioGroup(s.cases.length, () => setDone(false), INITIAL);
  const current = s.cases[selected];
  const answer = useRef<HTMLParagraphElement>(null);
  const moveFocus = useRef(false);

  // The command's button goes away when it succeeds; put focus on the answer
  // that replaced it. The focus move announces it, so the screen is not a
  // live region. A radio switch keeps focus on the radio, so a hidden status
  // says what the new case shows, the screen's own copy included.
  useEffect(() => {
    if (done && moveFocus.current) {
      moveFocus.current = false;
      answer.current?.focus();
    }
  }, [done]);

  const settled = done || current.error === null;
  const log = settled ? current.after : current.before;
  const runs = settled ? current.runsAfter : current.runsBefore;

  return (
    <Figure
      number={1}
      width="wide"
      caption="Pick where the connection dropped. The session offers to send the question again only when it can show the first try didn’t land."
    >
      <div className="blog-drop">
        <div className="blog-drop-picks" role="radiogroup" aria-label="Where the connection dropped">
          {s.cases.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <p className="blog-drop-summary">{current.summary}</p>
        <p className="blog-visually-hidden" role="status">
          {current.announce}
        </p>
        <div className="blog-drop-row">
          <section className="blog-drop-panel" aria-label="Screen">
            <p className="blog-drop-bar">Screen</p>
            <div className="blog-drop-screen">
              <p className="blog-drop-question">{s.question}</p>
              {settled ? (
                <p ref={answer} tabIndex={-1} className="blog-drop-answer">
                  {s.answer}
                </p>
              ) : current.error ? (
                <div className="blog-drop-error">
                  <p className="blog-drop-message">{current.error.message}</p>
                  {current.error.detail ? <p className="blog-drop-detail">{current.error.detail}</p> : null}
                  <button
                    type="button"
                    data-mdx-chrome
                    className="blog-drop-action"
                    onClick={() => {
                      moveFocus.current = true;
                      setDone(true);
                    }}
                  >
                    {current.action}
                  </button>
                </div>
              ) : null}
            </div>
          </section>
          <section className="blog-drop-panel" aria-label="Server">
            <p className="blog-drop-bar">Server</p>
            <div className="blog-drop-server">
              <ol className="blog-drop-log">
                {log.map((line, index) => (
                  <li key={index}>
                    <code>{line}</code>
                  </li>
                ))}
              </ol>
              <p className="blog-drop-runs">{s.runLabels[runs]}</p>
            </div>
          </section>
        </div>
      </div>
    </Figure>
  );
}
