'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { trip } from '../threadplane/scenario';
import { twoFrontendsScenario as s } from './scenario';

type Line = { role: 'user' | 'assistant'; text: string };

const FIRST_TURN: Line[] = [
  { role: 'user', text: trip.questions[0] },
  { role: 'assistant', text: trip.answers[0] },
];
const SECOND_TURN: Line[] = [
  { role: 'user', text: trip.questions[1] },
  { role: 'assistant', text: trip.answers[1] },
];

function Transcript({ lines, label, lastRef }: { lines: Line[]; label: string; lastRef: (node: HTMLLIElement | null) => void }) {
  if (!lines.length) return <p className="blog-screens-empty">No messages yet</p>;
  return (
    <ol className="blog-screens-log" aria-label={label}>
      {lines.map((line, index) => (
        <li
          key={index}
          ref={index === lines.length - 1 ? lastRef : undefined}
          tabIndex={index === lines.length - 1 ? -1 : undefined}
          data-role={line.role}
        >
          {line.text}
        </li>
      ))}
    </ol>
  );
}

/**
 * Figure 1 of "One Agent Backend, Two Frontends": Angular has asked the trip
 * planner its first question on thread 1. React asks the same follow-up on
 * thread 1 or on a thread of its own, and gets a different answer, because
 * the graph counts the questions in the thread it is given.
 */
export function TwoScreensFigure() {
  const { selected, radioProps } = useRadioGroup(s.react.choices.length);
  const choice = s.react.choices[selected];
  const [reactSent, setReactSent] = useState(false);
  const [angularLines, setAngularLines] = useState<Line[]>(FIRST_TURN);
  const [log, setLog] = useState<string[]>([s.log.angularSent]);
  const [focus, setFocus] = useState<{ panel: 'angular' | 'react'; at: number } | null>(null);
  const [status, setStatus] = useState('');
  const last = useRef<{ angular: HTMLLIElement | null; react: HTMLLIElement | null }>({ angular: null, react: null });

  // Sending removes the button that had focus, and a reload changes what the
  // transcript holds; either way focus goes to the newest message, which is
  // what announces it. Reset keeps focus on its button, so a hidden status
  // announces what it put back; any other action clears it.
  useEffect(() => {
    if (focus) last.current[focus.panel]?.focus();
  }, [focus]);

  const shared = choice.id === 'shared';
  const reactLines: Line[] = !reactSent
    ? []
    : shared
    ? [...FIRST_TURN, ...SECOND_TURN]
    : [
        { role: 'user', text: s.react.question },
        { role: 'assistant', text: choice.answer },
      ];

  const sendFromReact = () => {
    if (reactSent) return;
    setReactSent(true);
    setLog((lines) => [...lines, ...(shared ? [s.log.reactRead, s.log.reactShared] : [s.log.reactNew])]);
    setFocus({ panel: 'react', at: Date.now() });
    setStatus('');
  };

  const reloadAngular = () => {
    const sharedTurn = reactSent && shared;
    setAngularLines(sharedTurn ? [...FIRST_TURN, ...SECOND_TURN] : FIRST_TURN);
    setLog((lines) => [...lines, sharedTurn ? s.log.angularReadShared : s.log.angularReadAlone]);
    setFocus({ panel: 'angular', at: Date.now() });
    setStatus('');
  };

  const reset = () => {
    setReactSent(false);
    setAngularLines(FIRST_TURN);
    setLog([s.log.angularSent]);
    setFocus(null);
    setStatus(s.resetStatus);
  };

  return (
    <Figure
      number={1}
      width="wide"
      caption="Same words, same backend, different answers. What React gets back depends on the thread it opens, not on the framework."
    >
      <div className="blog-screens">
        <div className="blog-screens-row">
          <section className="blog-screens-app" aria-label={s.angular.label}>
            <p className="blog-screens-bar">
              <span>{s.angular.label}</span>
              <span>{s.angular.thread}</span>
            </p>
            <div className="blog-screens-body">
              <Transcript
                lines={angularLines}
                label="Angular messages"
                lastRef={(node) => {
                  last.current.angular = node;
                }}
              />
              <div className="blog-screens-actions">
                <button type="button" data-mdx-chrome className="blog-screens-secondary" onClick={reloadAngular}>
                  {s.angular.reload}
                </button>
              </div>
            </div>
          </section>
          <section className="blog-screens-app" aria-label={s.react.label}>
            <p className="blog-screens-bar">
              <span>{s.react.label}</span>
              <span>{choice.thread}</span>
            </p>
            <div className="blog-screens-body">
              <Transcript
                lines={reactLines}
                label="React messages"
                lastRef={(node) => {
                  last.current.react = node;
                }}
              />
              {reactSent ? null : (
                <div className="blog-screens-ask">
                  <div className="blog-screens-choices" role="radiogroup" aria-label={s.react.choiceLabel}>
                    {s.react.choices.map((item, index) => (
                      <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <p className="blog-screens-draft">{s.react.question}</p>
                  <div className="blog-screens-actions">
                    <button type="button" data-mdx-chrome className="blog-screens-primary" onClick={sendFromReact}>
                      {s.react.send}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
        <div className="blog-screens-footer">
          <ol className="blog-screens-server" aria-label="Server">
            {log.map((line, index) => (
              <li key={index}>
                <code>{line}</code>
              </li>
            ))}
          </ol>
          <button type="button" data-mdx-chrome className="blog-screens-reset" onClick={reset}>
            Reset
          </button>
        </div>
        <p className="blog-visually-hidden" role="status">
          {status}
        </p>
      </div>
    </Figure>
  );
}
