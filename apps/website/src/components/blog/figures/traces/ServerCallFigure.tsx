'use client';
import type { ReactNode } from 'react';
import { CodeResult } from '../CodeResult';
import { Figure } from '../Figure';
import { tracesScenario as s, type ServerCase } from './scenario';

function Result({ serverCase }: { serverCase: ServerCase }) {
  const { raw, destination, expect } = serverCase;
  return (
    <dl className="blog-server-result">
      <div>
        <dt>Model sends</dt>
        <dd>
          <code data-field="sends">{JSON.stringify(raw)}</code>
        </dd>
      </div>
      <div>
        <dt>Trip destination</dt>
        <dd>{destination ?? 'Not chosen'}</dd>
      </div>
      <div>
        <dt>Returns</dt>
        <dd>
          <code data-field="kind" data-kind={expect.kind}>
            {expect.kind}
          </code>
        </dd>
      </div>
      <div>
        <dt>Airline searches</dt>
        <dd data-field="searches">{expect.searches}</dd>
      </div>
      {'query' in expect ? (
        <div>
          <dt>Search</dt>
          <dd>
            <code data-field="query">{`to=${expect.query.to} after=${expect.query.after}`}</code>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/**
 * Figure 5 of the traces post. Wraps the post's runSearch fence, which stays
 * in the MDX as written, and runs the scenario's three calls through it.
 */
export function ServerCallFigure({ children }: { children: ReactNode }) {
  return (
    <Figure
      number={5}
      width="wide"
      caption={
        <>
          Send each call through <code>runSearch</code>. Only the one with a destination I picked reaches the airline.
        </>
      }
    >
      <CodeResult
        label="Calls to runSearch"
        cases={s.serverCases.map((serverCase) => ({
          id: serverCase.id,
          label: serverCase.label,
          lines: serverCase.lines,
          result: <Result serverCase={serverCase} />,
        }))}
      >
        {children}
      </CodeResult>
    </Figure>
  );
}
