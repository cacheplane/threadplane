'use client';
import { InlineCode } from '../ask-a-human/inline-code';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { fullstackScenario as s } from './scenario';

const EVENTS = s.stops.findIndex(({ id }) => id === 'events');

/**
 * Figure 1 of the full-stack AG-UI post: one question's trip from the chat to
 * the graph and back, with what each stop held in a recorded run. Opens on the
 * event stream, the stop the post is about.
 */
export function RoundTripFigure() {
  const { selected, radioProps } = useRadioGroup(s.stops.length, undefined, EVENTS);
  const stop = s.stops[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="One question, five stops. Only the two network stops are the AG-UI protocol, so either side can change without the other."
    >
      <div className="blog-trip">
        <div className="blog-trip-stops" role="radiogroup" aria-label="Stops">
          {s.stops.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome data-where={item.where} {...radioProps(index)}>
              <span className="blog-trip-where">{item.where}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="blog-trip-stop" aria-live="polite">
          <p className="blog-rt-label">{stop.language}</p>
          <pre data-stop={stop.id}>
            <code>{stop.code}</code>
          </pre>
          <p className="blog-trip-note">
            <InlineCode text={stop.note} />
          </p>
        </div>
      </div>
    </Figure>
  );
}
