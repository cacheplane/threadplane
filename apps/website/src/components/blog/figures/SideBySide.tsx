import type { ReactNode } from 'react';

/**
 * Two or more labelled panes, such as the React and Angular versions of the
 * same code, side by side when the figure is wide enough and stacked below
 * that. Server component, no JavaScript. Code blocks inside scroll inside
 * themselves.
 */
export function SideBySide({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="blog-side-by-side" role="group" aria-label={label}>
      <div className="blog-side-by-side-row">{children}</div>
    </div>
  );
}

/** One pane of a `SideBySide`, named by its label. */
export function SideBySidePane({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="blog-side-by-side-pane" role="group" aria-label={label}>
      <p className="blog-side-by-side-label" aria-hidden="true">
        {label}
      </p>
      {children}
    </div>
  );
}
