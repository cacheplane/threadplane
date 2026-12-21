import type { CSSProperties, ReactNode } from 'react';

export type FigureWidth = 'text' | 'wide' | 'full';

function isBlank(caption: ReactNode): boolean {
  if (caption === null || caption === undefined || caption === false) return true;
  return typeof caption === 'string' && caption.trim() === '';
}

/**
 * A numbered blog figure. Every figure says, in a full sentence under it,
 * what the reader should take from it; a figure without one fails the build.
 */
export function Figure({
  number,
  caption,
  width = 'text',
  minHeight,
  children,
}: {
  number: number;
  caption: ReactNode;
  width?: FigureWidth;
  /** Reserve this much height (px) so the page does not shift as the figure hydrates. */
  minHeight?: number;
  children: ReactNode;
}) {
  if (isBlank(caption)) throw new Error(`Figure ${number} needs a caption.`);
  // Figure numbers are unique on a page, so they make stable label ids.
  const captionId = `figure-${number}-caption`;
  const style = minHeight ? ({ '--figure-min-height': `${minHeight}px` } as CSSProperties) : undefined;
  return (
    <figure className="blog-figure" data-width={width} aria-labelledby={captionId}>
      <div className="blog-figure-body" style={style}>
        {children}
      </div>
      <figcaption id={captionId} className="blog-figure-caption">
        <b>Figure {number}.</b> {caption}
      </figcaption>
    </figure>
  );
}
