import type { ReactNode } from 'react';

/** Decorative glyph for a control whose label is supplied separately. */
export function ActionIcon({
  children,
  size = 16,
}: {
  readonly children: ReactNode;
  readonly size?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}
