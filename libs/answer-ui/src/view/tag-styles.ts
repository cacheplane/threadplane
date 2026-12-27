import { cellsStyles } from './cells-styles.js';
import { codeStyles } from './code-styles.js';
import { compassStyles } from './compass-styles.js';
import { formulaStyles } from './formula-styles.js';
import { graphStyles } from './graph-styles.js';
import { mapStyles } from './map-styles.js';
import { meterStyles } from './meter-styles.js';
import { playerStyles } from './player-styles.js';
import { plotStyles } from './plot-styles.js';
import { runwayStyles } from './runway-styles.js';
import { sequenceStyles } from './sequence-styles.js';
import { stepsStyles } from './steps-styles.js';
import { timelineStyles } from './timeline-styles.js';
import { tokensStyles } from './tokens-styles.js';
import { vectorsStyles } from './vectors-styles.js';

/**
 * The looks of the tags in `parts.ts`, to go after the rules for buttons. They
 * have a module of their own because the package has the whole style sheet as
 * one text, and drawing a tag asks for none of it.
 */
export const tagStyles = [
  codeStyles,
  tokensStyles,
  plotStyles,
  graphStyles,
  sequenceStyles,
  meterStyles,
  timelineStyles,
  formulaStyles,
  stepsStyles,
  mapStyles,
  cellsStyles,
  compassStyles,
  vectorsStyles,
  runwayStyles,
  playerStyles,
].join('');
