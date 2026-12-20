'use client';
import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

export interface CodeCase {
  id: string;
  label: string;
  /** 1-based line numbers of the fence to highlight for this case. */
  lines: readonly number[];
  result: ReactNode;
}

const NEXT: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * A code block beside what it does. Pick a case and the lines that run for
 * it light up while the result appears next to the code.
 *
 * The bands are drawn over the block, not inside it, from each line's index
 * times the block's line height, so the code itself is left exactly as MDX
 * rendered it.
 */
export function CodeResult({ label, cases, children }: { label: string; cases: readonly CodeCase[]; children: ReactNode }) {
  const [selected, setSelected] = useState(0);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const current = cases[selected];

  const choose = (index: number) => {
    const next = (index + cases.length) % cases.length;
    setSelected(next);
    radios.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key in NEXT) choose(selected + NEXT[event.key]);
    else if (event.key === 'Home') choose(0);
    else if (event.key === 'End') choose(cases.length - 1);
    else return;
    event.preventDefault();
  };

  return (
    <div className="blog-code-result">
      <div className="blog-code-result-cases" role="radiogroup" aria-label={label}>
        {cases.map((item, index) => (
          <button
            key={item.id}
            ref={(node) => {
              radios.current[index] = node;
            }}
            type="button"
            role="radio"
            data-mdx-chrome
            aria-checked={index === selected}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => choose(index)}
            onKeyDown={onKeyDown}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="blog-code-result-panes">
        <div className="blog-code-result-code">
          {children}
          <div className="blog-code-hl-layer" aria-hidden="true">
            {current.lines.map((line) => (
              <span key={line} className="blog-code-hl" style={{ '--hl-line': String(line) } as CSSProperties} />
            ))}
          </div>
        </div>
        <div className="blog-code-result-output" aria-live="polite">
          {current.result}
        </div>
      </div>
    </div>
  );
}
