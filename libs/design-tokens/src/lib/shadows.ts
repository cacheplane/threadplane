/** Cards use a border for separation. Preserve the shadow roles for overrides. */
export const shadows = Object.freeze({
  sm: 'none',
  md: 'none',
  lg: 'none',
  /**
   * Keyboard focus ring. Deliberately scope navy and NOT the signal yellow:
   * a yellow ring on a white page is 1.84:1 and effectively invisible.
   */
  focus: '0 0 0 3px rgba(21, 37, 62, 0.30)',
} as const);

export type Shadows = typeof shadows;
