/**
 * Border radius scale.
 *
 * `sm` for compact controls, `md` for standard controls, `lg` for cards
 * and frames, `xl` for dialogs and `full` for pills and avatars.
 */
export const radius = Object.freeze({
  sm: '6px',
  md: '8px',
  lg: '12px',
  xl: '16px',
  full: '999px',
} as const);

export type Radius = typeof radius;
