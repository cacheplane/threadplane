'use client';
import { useState } from 'react';
import { ChatReplay, type ReplayTurn } from '../ChatReplay';
import { Figure } from '../Figure';
import { useReplay } from '../use-replay';
import { agUiScenario as s, type Run } from './scenario';

type Answer = 'cleared' | 'kept';

const { link, save, clear } = s;

const TURNS: ReplayTurn[] = [
  { id: 'save', role: 'user', text: save.ask },
  { id: 'ran', role: 'event', text: save.ran },
  {
    id: 'card',
    role: 'assistant',
    text: (
      <span className="blog-link-card">
        <strong>{link.title}</strong>
        <span>{link.why}</span>
        <span className="blog-link-card-url">{link.url}</span>
      </span>
    ),
  },
  { id: 'reply', role: 'assistant', text: save.reply },
  { id: 'clear', role: 'user', text: clear.ask },
];

/** How many runs have been sent once each turn is on screen. */
const RUNS_AT = [1, 2, 3, 3, 4] as const;

/**
 * Figure 1 of the AG-UI tutorial: the reading-list conversation beside the
 * POSTs it takes. Opens with the whole exchange up to the question, which is
 * also the reading without JavaScript; answer it to send the fifth run.
 */
export function ReadingListRunsFigure() {
  const { shown, replay, done } = useReplay(TURNS.length, 900);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const runs: Run[] = [
    ...s.runs.slice(0, RUNS_AT[shown - 1]),
    ...(answer ? [s.lastRun[answer]] : []),
  ];
  const saved = answer === 'cleared' || shown < 2 ? 0 : 1;

  const start = () => {
    setAnswer(null);
    replay();
  };

  return (
    <Figure
      number={1}
      width="wide"
      caption="Every browser tool call ends a run, and its result starts the next one. Each POST carries the same three tools, and none of them runs on the server."
    >
      <div className="blog-runs">
        <div className="blog-runs-row">
          <section className="blog-runs-pane" aria-label="The chat">
            <p className="blog-runs-store">
              <span>Saved links</span>
              <code>{saved}</code>
            </p>
            <ChatReplay
              label="Reading list chat"
              turns={TURNS}
              shown={shown}
              decision={
                done && answer === null
                  ? {
                      title: clear.title,
                      actions: [
                        { id: 'cleared', label: clear.approve },
                        { id: 'kept', label: clear.cancel },
                      ],
                      onSelect: (id) => setAnswer(id as Answer),
                      note: clear.reason,
                    }
                  : null
              }
              after={
                answer ? (
                  <div className="blog-runs-after">
                    <p className="blog-runs-record">{clear.record[answer]}</p>
                    <p className="blog-runs-reply">{clear.reply[answer]}</p>
                  </div>
                ) : null
              }
            />
          </section>
          <section className="blog-runs-pane" aria-label="Runs">
            <p className="blog-stream-heading">Runs</p>
            <ol className="blog-runs-list">
              {runs.map((run, index) => (
                <li key={index}>
                  <p className="blog-runs-post">
                    <code>POST /agent</code>
                    <span className="blog-runs-number">{index + 1}</span>
                  </p>
                  <p className="blog-runs-sent">{run.sent}</p>
                  <p className="blog-runs-tools">{s.toolsLabel}</p>
                  <p className="blog-runs-ended">{run.ended}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className="blog-runs-footer">
          <button
            type="button"
            data-mdx-chrome
            className="blog-runs-replay"
            onClick={start}
          >
            Replay
          </button>
        </div>
      </div>
    </Figure>
  );
}
