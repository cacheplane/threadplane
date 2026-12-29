import { tones } from './color.js';

/** Match the renderer's SVG attributes on pages without a theme. */
const paint = (name: keyof typeof tones) =>
  `var(--tp-answer-ui-${name}-used, ${tones[name][0]})`;

export const tonePaints = {
  good: paint('good'),
  warn: paint('warn'),
  bad: paint('bad'),
  info: paint('info'),
};
