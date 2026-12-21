'use client';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { InlineCode } from './inline-code';
import { askScenario as s } from './scenario';

const REPO = 'https://github.com/cacheplane/threadplane/blob/main/';
const NAVLOG = 'https://github.com/cacheplane/b4run/blob/main/examples/navlog/server/src/app/navlog/index.ts';
const PYDANTIC = 'https://pydantic.dev/docs/ai/tools-toolsets/deferred-tools/';

const LINKS: Record<(typeof s.pauseCases)[number]['id'], string> = {
  langgraph: REPO + 'examples/chat/python/src/backups.py',
  'agent-framework': REPO + 'cockpit/runtimes/microsoft-agent-framework/python/src/agent.py',
  strands: REPO + 'cockpit/runtimes/aws-strands/python/src/agent.py',
  mastra: REPO + 'deployments/ag-ui-mastra/agents.mjs',
  'pydantic-ai': PYDANTIC,
  b4run: NAVLOG,
};

/**
 * Figure 3 of the ask-a-human post: where six frameworks pause. The post
 * passes one fence per framework, in `pauseCases` order; the figure shows the
 * chosen one with its pausing lines lit. Every fence is in the server HTML,
 * so crawlers and readers without JavaScript keep the code; only the first
 * is shown to them.
 */
export function PauseCodeFigure({ children }: { children: ReactNode }) {
  const { selected, radioProps } = useRadioGroup(s.pauseCases.length);
  const current = s.pauseCases[selected];
  const fences = Children.toArray(children).filter(isValidElement);
  if (fences.length !== s.pauseCases.length) {
    throw new Error('PauseCodeFigure needs one code fence per framework.');
  }

  return (
    <Figure
      number={3}
      width="wide"
      caption="Six frameworks, one idea: the tool says what it’s about to do, pauses, and only acts on an explicit yes. The lit lines are where each one stops."
    >
      <div className="blog-code-result blog-pause-code">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="Framework">
          {s.pauseCases.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="blog-code-result-panes">
          <dl className="blog-code-result-output blog-pause-facts" aria-live="polite">
            <div>
              <dt>Pauses with</dt>
              <dd>
                <InlineCode text={current.pauses} />
              </dd>
            </div>
            <div>
              <dt>The answer</dt>
              <dd>
                <InlineCode text={current.answer} />
              </dd>
            </div>
            <div>
              <dt>Reach for it</dt>
              <dd>
                <InlineCode text={current.pick} />
              </dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>
                <a href={LINKS[current.id]}>{current.sourceLabel}</a>
              </dd>
            </div>
          </dl>
          <div className="blog-code-result-code">
            {fences.map((fence, index) => (
              <div key={s.pauseCases[index].id} className="blog-pause-fence" hidden={index !== selected}>
                {fence}
              </div>
            ))}
            <div className="blog-code-hl-layer" aria-hidden="true">
              {current.lines.map((line) => (
                <span key={line} className="blog-code-hl" style={{ '--hl-line': String(line) } as CSSProperties} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Figure>
  );
}
