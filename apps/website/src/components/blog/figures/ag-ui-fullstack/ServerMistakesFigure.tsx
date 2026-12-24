'use client';
import { ChatRows } from '../ChatRows';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { fullstackScenario as s, type Screen } from './scenario';

function Chat({ label, screen }: { label: string; screen: Screen }) {
  return (
    <section className="blog-stream-pane" aria-label={label}>
      <p className="blog-stream-heading">{label}</p>
      <div className="blog-chat blog-stream-chat">
        <ChatRows
          rows={[{ role: 'user' as const, text: s.question }, ...screen.rows.map((text) => ({ role: 'assistant' as const, text }))]}
        />
        {screen.error ? <p className="blog-ending-alert">{screen.error}</p> : null}
      </div>
    </section>
  );
}

/** What a screen reader hears, one reply at a time. */
const spoken = ({ rows, error }: Screen) =>
  [...rows.map((row) => `“${row.trim()}”`), error].filter(Boolean).join(', ') || 'no reply';

/**
 * Figure 2 of the full-stack AG-UI post: a recorded reply with one server
 * mistake at a time, and the chat just before and just after the final
 * snapshot. Opens on the mistake that hides best.
 */
export function ServerMistakesFigure() {
  const { selected, radioProps } = useRadioGroup(s.mistakes.length, undefined, s.opens);
  const mistake = s.mistakes[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The final snapshot repairs a broken reply. A chat can look right when the run ends and still have been wrong while the reader was watching."
    >
      <div className="blog-stream">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="What the server gets wrong">
          {s.mistakes.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <p className="blog-mistake-what" aria-live="polite">
          {mistake.what}
          <span className="blog-visually-hidden">
            {' '}
            While it streams, the chat shows {spoken(mistake.streaming)}. After the stream closes, it shows {spoken(mistake.ended)}.
          </span>
        </p>
        <ol className="blog-stream-events" aria-label="Events, shortened">
          {mistake.events.map((item, index) => (
            <li key={index} data-wrong={item.wrong ? '' : undefined}>
              <code>{item.event}</code>
              {item.detail ? <span className="blog-stream-detail">{item.detail}</span> : null}
            </li>
          ))}
        </ol>
        <div className="blog-stream-panes">
          <Chat label="While it streams" screen={mistake.streaming} />
          <Chat label="After the stream closes" screen={mistake.ended} />
        </div>
      </div>
    </Figure>
  );
}
