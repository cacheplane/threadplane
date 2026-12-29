/** Four-pixel steps shared by page layout and controls. */
const steps = Object.freeze({
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '20px',
  6: '24px',
  7: '28px',
  8: '32px',
  9: '36px',
  10: '40px',
  11: '44px',
  12: '48px',
  14: '56px',
  16: '64px',
  18: '72px',
  20: '80px',
  24: '96px',
} as const);

/** Mobile defaults. Website layout breakpoints select larger steps as space allows. */
export const space = Object.freeze({
  steps,
  sectionY: steps[16],
  sectionYTight: steps[12],
  pageTop: steps[8],
  cardPadding: steps[6],
  containerX: steps[4],
  containerMax: '1180px',
  controlSm: steps[8],
  controlMd: steps[9],
  controlLg: steps[11],
} as const);

export type Space = typeof space;
