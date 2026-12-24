'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { doors } from './scenario';

const ANNOUNCEMENTS = [
  'Showing get_weather offered to your own assistant over AG-UI.',
  'Showing get_weather offered to the browser’s agent over WebMCP.',
] as const;

/**
 * Figure 1 of the AG-UI vs WebMCP post: one browser function offered through
 * each door, and what crosses the wire each way.
 */
export function DoorsFigure() {
  const { selected, radioProps } = useRadioGroup(doors.length);
  const door = doors[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The same get_weather function runs in your page either way. What changes is whose agent asks for it, and who sees the conversation."
    >
      <div className="blog-chart">
        <div
          className="blog-chart-choices"
          role="radiogroup"
          aria-label="Who asks for the tool"
        >
          {doors.map((item, index) => (
            <button
              key={item.label}
              type="button"
              data-mdx-chrome
              {...radioProps(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <ol className="blog-doors-hops">
          {door.hops.map((hop, index) => (
            <li key={hop.what} className="blog-doors-hop">
              <p className="blog-doors-route">
                <span className="blog-doors-step">{index + 1}</span>
                <span>{hop.from}</span>
                <span aria-hidden="true">→</span>
                <span className="blog-visually-hidden">to</span>
                <span>{hop.to}</span>
              </p>
              <p className="blog-doors-what">{hop.what}</p>
              {'code' in hop && hop.code ? (
                <pre className="blog-doors-code">
                  <code>{hop.code}</code>
                </pre>
              ) : null}
              {'says' in hop && hop.says ? (
                <p className="blog-doors-says">{hop.says}</p>
              ) : null}
            </li>
          ))}
        </ol>
        <p className="blog-doors-sees">{door.sees}</p>
        <p className="blog-doors-note">{door.note}</p>
        <p className="blog-visually-hidden" role="status">
          {ANNOUNCEMENTS[selected]}
        </p>
      </div>
    </Figure>
  );
}
