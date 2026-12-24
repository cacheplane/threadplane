import type { AgentDecision } from '@threadplane/core';
import { offeredView } from './offered';

const percent = (probability: number) => `${Math.round(probability * 100)}%`;

/**
 * Shows which components the decision model offered for the latest message,
 * with the probability it gave each one.
 */
export function OfferedPanel({ decisions, catalog }: {
  readonly decisions: readonly AgentDecision[] | undefined;
  readonly catalog: readonly string[];
}) {
  const view = offeredView(decisions, catalog);
  return (
    <section className="offered-panel" aria-labelledby="offered-panel-heading">
      <h3 id="offered-panel-heading">Offered components</h3>
      {view.status === 'none' ? (
        <p>Send a message to see which components the decision model offers.</p>
      ) : (
        <>
          {view.status === 'abstained' && (
            <p>No component was a confident match, so every component was offered.</p>
          )}
          {view.status === 'failed' && (
            <p>The decision failed ({view.reason}), so every component was offered.</p>
          )}
          <ul>
            {view.rows.map((row) => (
              <li key={row.name} data-offered={String(row.offered)}>
                <code title={row.name}>{row.name}</code>
                <span className="offered-panel__probability">
                  {row.probability === undefined ? '—' : percent(row.probability)}
                </span>
                <span className="offered-panel__label">{row.offered ? 'Offered' : 'Held back'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
