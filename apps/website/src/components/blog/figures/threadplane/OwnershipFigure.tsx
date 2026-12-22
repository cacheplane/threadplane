'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { threadplaneScenario as s } from './scenario';

/** The answers start selected: the piece two layers share, and the server's first state. */
const INITIAL = s.items.findIndex((item) => item.id === 'answers');

/**
 * Figure 1 of "What Is a Threadplane for AI Agents?": pick a piece of the
 * trip screen and see which layer keeps it, where the snapshot shows it, and
 * what a reload leaves of it.
 */
export function OwnershipFigure() {
  const { selected, radioProps } = useRadioGroup(s.items.length, undefined, INITIAL);
  const item = s.items[selected];
  const owners: readonly string[] = item.owners;

  return (
    <Figure
      number={1}
      width="wide"
      caption="Pick a piece of the trip screen. Where it lives decides what a reload leaves you with."
    >
      <div className="blog-own">
        <div className="blog-own-picks" role="radiogroup" aria-label="Pieces of the trip screen">
          {s.items.map((entry, index) => (
            <button key={entry.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {entry.label}
            </button>
          ))}
        </div>
        <div className="blog-own-body">
          <ol className="blog-own-layers" aria-label="Layers">
            {s.layers.map((layer) => {
              const active = owners.includes(layer.id);
              return (
                <li key={layer.id} className="blog-own-layer" data-active={active ? '' : undefined}>
                  <span className="blog-own-layer-name">{layer.label}</span>
                  <span className="blog-own-layer-detail">{layer.detail}</span>
                  {active ? <span className="blog-own-badge">Keeps it</span> : null}
                </li>
              );
            })}
          </ol>
          <dl className="blog-own-facts" aria-live="polite" aria-atomic="true">
            <div>
              <dt>Example</dt>
              <dd className="blog-own-example">{item.example}</dd>
            </div>
            <div>
              <dt>Kept by</dt>
              <dd>{item.keptBy}</dd>
            </div>
            <div>
              <dt>In the snapshot</dt>
              <dd>{item.field ? <code>{item.field}</code> : 'Not in it'}</dd>
            </div>
            <div>
              <dt>After a reload</dt>
              <dd>{item.reload}</dd>
            </div>
          </dl>
        </div>
      </div>
    </Figure>
  );
}
