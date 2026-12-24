import type { ReactNode, HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

type Elevation = 'sm' | 'md' | 'lg';

interface BrowserFrameProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Faux URL shown in the address bar. */
  url?: string;
  /** Optional controls at the end of the title bar. */
  actions?: ReactNode;
  /** Degrees of rotation for collage stacking. */
  rotate?: number;
  /** Elevation tier — defaults to `md`. */
  elevation?: Elevation;
  /** Optional max-width override. */
  maxWidth?: number | string;
}

export function BrowserFrame({
  children,
  url,
  actions,
  rotate = 0,
  elevation = 'md',
  maxWidth,
  className,
  style,
  ...rest
}: BrowserFrameProps) {
  return (
    <div
      data-ui="browser-frame"
      data-elevation={elevation}
      className={cn(className)}
      data-rotated={rotate ? '' : undefined}
      style={{
        // Genuinely dynamic — computed from unbounded caller props, passed as
        // custom properties (the lint-guard escape hatch); ui.css consumes
        // them. Everything else is static and lives in ui.css.
        ...(rotate ? { '--frame-rotate': `${rotate}deg` } : null),
        ...(maxWidth !== undefined ? { '--frame-max': typeof maxWidth === 'number' ? `${maxWidth}px` : maxWidth } : null),
        ...style,
      } as React.CSSProperties}
      {...rest}
    >
      {/* Title bar */}
      <div data-ui="browser-frame-titlebar">
        {/* Traffic lights */}
        <div data-ui="browser-frame-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        {/* URL pill */}
        {url ? <div data-ui="browser-frame-url">{url}</div> : null}
        {/* Right spacer to balance traffic lights */}
        {actions ?? <div data-ui="browser-frame-spacer" aria-hidden="true" />}
      </div>

      {/* Frame body */}
      <div data-ui="browser-frame-body">{children}</div>
    </div>
  );
}
