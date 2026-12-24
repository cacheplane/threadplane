'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { fixtureScenario as s } from './scenario';

/**
 * Figure 2 of the fixture replay post: a bug that heals before the run ends,
 * seen by an assertion at the end and by one on every frame.
 */
export function MidStreamFigure() {
  const consumerLabel = useId();
  const checkLabel = useId();
  const consumers = useRadioGroup(s.consumers.length);
  const checks = useRadioGroup(s.checks.length);
  const consumer = s.consumers[consumers.selected].id;
  const check = s.checks[checks.selected].id;
  const shown = s.briefShown[consumer];
  const last = shown.length - 1;
  const result = s.results[consumer][check];

  return (
    <Figure
      number={2}
      width="wide"
      caption="The stray bubble is gone before the run ends, so a check at the end passes either way. Only a check on every frame can tell the two apart."
    >
      <div className="blog-midstream">
        <div className="blog-reward-controls">
          <div className="blog-reward-control">
            <p id={consumerLabel} className="blog-reward-control-label">
              Transcript built by
            </p>
            <div className="blog-reward-options" role="radiogroup" aria-labelledby={consumerLabel}>
              {s.consumers.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...consumers.radioProps(index)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="blog-reward-control">
            <p id={checkLabel} className="blog-reward-control-label">
              The test
            </p>
            <div className="blog-reward-options" role="radiogroup" aria-labelledby={checkLabel}>
              {s.checks.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...checks.radioProps(index)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <ol className="blog-midstream-frames" aria-label="The transcript after each frame">
          {s.frames.map((frame, index) => (
            <li
              key={index}
              data-brief={shown[index] ? '' : undefined}
              data-checked={check === 'every' || index === last ? '' : undefined}
            >
              <span className="blog-runstate-index">{index + 1}</span>
              <code>{frame}</code>
              <span className="blog-midstream-state">{shown[index] ? 'Brief in the transcript' : 'Clean'}</span>
              {check === 'every' || index === last ? <span className="blog-visually-hidden">{s.checkedHint}</span> : null}
            </li>
          ))}
        </ol>
        <div className="blog-midstream-result" aria-live="polite">
          <p className="blog-midstream-assertion">{s.assertion}</p>
          <p className="blog-midstream-verdict" data-pass={result === 'Passes' ? '' : undefined}>
            {result}
          </p>
        </div>
      </div>
    </Figure>
  );
}
