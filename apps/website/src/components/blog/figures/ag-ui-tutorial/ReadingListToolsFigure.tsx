'use client';
import type { ReactNode } from 'react';
import { CodeResult } from '../CodeResult';
import { Figure } from '../Figure';
import { agUiScenario as s } from './scenario';

type Tool = (typeof s.tools)[number];

function Result({ tool }: { tool: Tool }) {
  return (
    <dl className="blog-server-result">
      <div>
        <dt>Helper</dt>
        <dd>
          <code>{tool.kind}</code>
        </dd>
      </div>
      <div>
        <dt>Result comes from</dt>
        <dd>{tool.source}</dd>
      </div>
      <div>
        <dt>Sends</dt>
        <dd>
          <code>{tool.result}</code>
        </dd>
      </div>
      <div>
        <dt>Then</dt>
        <dd>{tool.next}</dd>
      </div>
    </dl>
  );
}

/**
 * Figure 2 of the AG-UI tutorial. Wraps the post's registry fence, which
 * stays in the MDX as written, and lights up each tool's lines.
 */
export function ReadingListToolsFigure({ children }: { children: ReactNode }) {
  return (
    <Figure
      number={2}
      width="wide"
      caption="Each helper gets its result from a different place: a handler, the chat itself or the person. The model sees the same kind of tool every time, and only the browser knows the difference."
    >
      <CodeResult
        label="Tools in the registry"
        cases={s.tools.map((tool) => ({
          id: tool.id,
          label: tool.label,
          lines: tool.lines,
          result: <Result tool={tool} />,
        }))}
      >
        {children}
      </CodeResult>
    </Figure>
  );
}
