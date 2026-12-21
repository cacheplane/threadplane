'use client';
import type { ReactNode } from 'react';
import { CodeResult } from '../CodeResult';
import { Figure } from '../Figure';
import { threadplaneScenario as s } from './scenario';

/**
 * Figure 2 of "What Is a Threadplane for AI Agents?". Wraps the post's
 * excerpt of the core session contract, which stays in the MDX as written,
 * and lights up the members each job uses.
 */
export function ContractFigure({ children }: { children: ReactNode }) {
  return (
    <Figure
      number={2}
      width="wide"
      caption="Every screen talks to the agent through these few members, whichever framework draws it."
    >
      <CodeResult
        label="What a screen does with a session"
        cases={s.contract.cases.map((item) => ({
          id: item.id,
          label: item.label,
          lines: item.lines,
          result: <p>{item.result}</p>,
        }))}
      >
        {children}
      </CodeResult>
    </Figure>
  );
}
