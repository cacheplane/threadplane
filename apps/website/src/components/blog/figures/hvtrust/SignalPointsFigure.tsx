'use client';
import type { CSSProperties } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { hvtrustScenario } from './scenario';

const { dimensions, rest, signals, evidenceTotal } = hvtrustScenario;

/** A width as a share of the widest dimension (Safety, 25). */
const share = (points: number, of: number) =>
  ({ '--share': `${(points / of) * 100}%` } as CSSProperties);
const WIDEST = Math.max(...dimensions.map((d) => d.weight));

/**
 * Figure 1 of the HVTrust post: the three dimensions HVTracker scores from
 * supply-chain evidence, split into the signals that fed them on June 24.
 * Pick a signal and its parts light up in every dimension it feeds.
 */
export function SignalPointsFigure() {
  const { selected, radioProps } = useRadioGroup(signals.length);
  const signal = signals[selected];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The OpenSSF Scorecard and npm provenance each count in two dimensions. Stars count in none of the three."
    >
      <div className="blog-hvtrust">
        <div
          className="blog-hvtrust-signals"
          role="radiogroup"
          aria-label="Signal"
        >
          {signals.map((item, index) => (
            <button
              key={item.id}
              type="button"
              data-mdx-chrome
              {...radioProps(index)}
            >
              <span className="blog-hvtrust-signal-label">{item.label}</span>
              <span className="blog-hvtrust-signal-reading">
                {item.reading}
              </span>
            </button>
          ))}
        </div>
        <ul className="blog-hvtrust-dimensions" aria-label="Dimensions">
          {dimensions.map((dimension) => (
            <li key={dimension.id} className="blog-hvtrust-dimension">
              <p className="blog-hvtrust-dimension-head">
                <span className="blog-hvtrust-dimension-name">
                  {dimension.name}
                </span>
                <span className="blog-hvtrust-dimension-score">
                  {dimension.score}
                </span>
              </p>
              <div
                className="blog-hvtrust-track"
                style={share(dimension.weight, WIDEST)}
              >
                {dimension.parts.map((part) => {
                  const label = signals.find(
                    (s) => s.id === part.signal
                  )?.label;
                  return (
                    <span
                      key={part.signal}
                      className="blog-hvtrust-part"
                      data-on={part.signal === signal.id ? 'true' : 'false'}
                      style={share(Number(part.points), dimension.weight)}
                    >
                      <span className="blog-visually-hidden">{label}</span>
                      <span className="blog-hvtrust-part-points">
                        {part.points}
                      </span>
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
          {rest.map((dimension) => (
            <li
              key={dimension.name}
              className="blog-hvtrust-dimension"
              data-rest="true"
            >
              <p className="blog-hvtrust-dimension-head">
                <span className="blog-hvtrust-dimension-name">
                  {dimension.name}
                </span>
                <span className="blog-hvtrust-dimension-score">
                  {dimension.score}
                </span>
              </p>
              <p className="blog-hvtrust-rest">{dimension.inputs}</p>
            </li>
          ))}
        </ul>
        <div className="blog-hvtrust-footer">
          <p className="blog-hvtrust-summary" role="status">
            {signal.summary}
          </p>
          <p className="blog-hvtrust-total">
            <span>Evidence dimensions</span> <b>{evidenceTotal}</b>
          </p>
        </div>
      </div>
    </Figure>
  );
}
