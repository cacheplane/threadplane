'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { subgraphsScenario as s } from './scenario';

const LAST = s.steps.length - 1;

/**
 * Figure 1 of the subgraphs post: one run of the cockpit subgraphs example,
 * frame by frame, with the child on its own schema or (a sketch) on the
 * parent's messages. Opens on the finished run with the example's schema.
 */
export function SubgraphStreamFigure() {
  const framesLabel = useId();
  const schemaLabel = useId();
  const frames = useRadioGroup(s.steps.length, undefined, LAST);
  const schemas = useRadioGroup(s.schemas.length);
  const step = s.steps[frames.selected];
  const schema = s.schemas[schemas.selected].id;
  const transcript = step.transcript[schema];

  return (
    <Figure
      number={1}
      width="wide"
      caption="The child’s brief streams onto its own entry in subagents(). It only reaches the transcript if the child writes to the parent’s messages."
    >
      <div className="blog-subgraph">
        <div className="blog-reward-control">
          <p id={schemaLabel} className="blog-reward-control-label">
            The child’s state
          </p>
          <div className="blog-reward-options" role="radiogroup" aria-labelledby={schemaLabel}>
            {s.schemas.map((item, index) => (
              <button key={item.id} type="button" data-mdx-chrome {...schemas.radioProps(index)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="blog-runstate blog-subgraph-body">
          <div className="blog-runstate-events">
            <p id={framesLabel} className="blog-runstate-heading">
              Stream frames, in order
            </p>
            <div className="blog-runstate-list" role="radiogroup" aria-labelledby={framesLabel}>
              {s.steps.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...frames.radioProps(index)}>
                  <span className="blog-runstate-index" aria-hidden="true">
                    {index + 1}
                  </span>
                  <code>{item.event}</code>
                </button>
              ))}
            </div>
          </div>
          <div className="blog-runstate-state" aria-live="polite">
            <p className="blog-subgraph-note">{step.note}</p>
            <p className="blog-runstate-heading">
              <code>messages()</code>
            </p>
            <ol className="blog-subgraph-transcript">
              {transcript.map((bubble, index) => (
                <li
                  key={index}
                  className="blog-subgraph-bubble"
                  data-role={bubble.role}
                  data-brief={bubble.text === s.brief ? '' : undefined}
                >
                  {bubble.text}
                </li>
              ))}
            </ol>
            <dl className="blog-runstate-fields">
              <div>
                <dt>
                  <code>subagents()</code>
                </dt>
                <dd>{step.subagents}</dd>
              </div>
              <div>
                <dt>
                  <code>status()</code>
                </dt>
                <dd>
                  <code>{`'${step.status}'`}</code>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </Figure>
  );
}
