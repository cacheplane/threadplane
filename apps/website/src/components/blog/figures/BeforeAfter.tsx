import type { ReactNode } from 'react';

/** Two versions of one moment, side by side from 640px and stacked below. */
export function BeforeAfter({
  beforeLabel,
  afterLabel,
  before,
  after,
}: {
  beforeLabel: string;
  afterLabel: string;
  before: ReactNode;
  after: ReactNode;
}) {
  return (
    <div className="blog-before-after">
      <div className="blog-before-after-panel" role="group" aria-label={beforeLabel} data-side="before">
        <p className="blog-before-after-label" aria-hidden="true">
          {beforeLabel}
        </p>
        {before}
      </div>
      <div className="blog-before-after-panel" role="group" aria-label={afterLabel} data-side="after">
        <p className="blog-before-after-label" aria-hidden="true">
          {afterLabel}
        </p>
        {after}
      </div>
    </div>
  );
}
