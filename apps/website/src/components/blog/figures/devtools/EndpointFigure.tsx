'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { devtoolsScenario as s } from './scenario';

/**
 * The DevTools post's figure: one failing run through the endpoint as written
 * and with the fix, and what four readers of the stream make of it.
 */
export function EndpointFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.endpoints.length);
  const endpoint = s.endpoints[selected].id;
  const panel = s.panel[endpoint];
  const chat = s.chat[endpoint];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The runtime throws partway through a tool call. As written, the stream just stops; with the fix, it closes the call and ends the run."
    >
      <div className="blog-endpoint">
        <p id={label} className="blog-visually-hidden">
          Endpoint
        </p>
        <div className="blog-reward-options" role="radiogroup" aria-labelledby={label}>
          {s.endpoints.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <p className="blog-visually-hidden" aria-live="polite">
          {s.summary[endpoint]}
        </p>
        <div className="blog-endpoint-board">
          <div className="blog-endpoint-card">
            <p className="blog-endpoint-heading">{s.headings.wire}</p>
            <ol className="blog-endpoint-wire">
              {s.wire[endpoint].map((type, index) => (
                <li key={index} data-added={index >= s.wire.before.length ? '' : undefined}>
                  <code>{type}</code>
                </li>
              ))}
              <li className="blog-endpoint-closed">{s.closed}</li>
            </ol>
          </div>
          <div className="blog-endpoint-card">
            <p className="blog-endpoint-heading">{s.headings.panel}</p>
            <p className="blog-endpoint-outcome">{s.outcomeLabel[endpoint]}</p>
            {panel.issues.length ? (
              <ul className="blog-endpoint-issues">
                {panel.issues.map((issue) => (
                  <li key={issue.code} data-severity={issue.severity}>
                    <span className="blog-endpoint-severity">{issue.severity}</span>
                    <code>{issue.code}</code>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="blog-endpoint-clean">{s.noIssues}</p>
            )}
          </div>
          <div className="blog-endpoint-card">
            <p className="blog-endpoint-heading">
              <code>{s.headings.verify}</code>
            </p>
            <p>{s.verify[endpoint]}</p>
          </div>
          <div className="blog-endpoint-card">
            <p className="blog-endpoint-heading">{s.headings.chat}</p>
            <p className="blog-endpoint-message">{chat.message}</p>
            {chat.detail ? <p className="blog-endpoint-detail">{chat.detail}</p> : null}
            <p className="blog-endpoint-action" data-retry={endpoint === 'after' ? '' : undefined}>
              {chat.action}
            </p>
          </div>
        </div>
      </div>
    </Figure>
  );
}
