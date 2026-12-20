'use client';
import type { CSSProperties, ReactNode } from 'react';
import { useRadioGroup } from './use-radio-group';

export interface CodeCase {
  id: string;
  label: string;
  /** 1-based line numbers of the fence to highlight for this case. */
  lines: readonly number[];
  result: ReactNode;
}

/**
 * A code block with what it does. Pick a case and the lines that run for it
 * light up while the result appears above the code, which keeps the full
 * figure width so it does not scroll sideways.
 *
 * The bands are drawn over the block, not inside it, from each line's index
 * times the block's line height, so the code itself is left exactly as MDX
 * rendered it.
 */
export function CodeResult({ label, cases, children }: { label: string; cases: readonly CodeCase[]; children: ReactNode }) {
  const { selected, radioProps } = useRadioGroup(cases.length);
  const current = cases[selected];

  return (
    <div className="blog-code-result">
      <div className="blog-code-result-cases" role="radiogroup" aria-label={label}>
        {cases.map((item, index) => (
          <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="blog-code-result-panes">
        <div className="blog-code-result-output" aria-live="polite">
          {current.result}
        </div>
        <div className="blog-code-result-code">
          {children}
          <div className="blog-code-hl-layer" aria-hidden="true">
            {current.lines.map((line) => (
              <span key={line} className="blog-code-hl" style={{ '--hl-line': String(line) } as CSSProperties} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
