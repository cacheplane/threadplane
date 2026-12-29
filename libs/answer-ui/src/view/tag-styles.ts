import { unicodeStyles } from './unicode-styles.js';
import { motionGraphStyles } from './motion-graph-styles.js';
import { balanceStyles } from './balance-styles.js';
import { evidenceStyles } from './evidence-styles.js';
import { equationStyles } from './equation-styles.js';
import { sliceStyles } from './slice-styles.js';
import { lineageStyles } from './lineage-styles.js';
import { counterexampleStyles } from './counterexample-styles.js';
import { cellsStyles } from './cells-styles.js';
import { codeStyles } from './code-styles.js';
import { compassStyles } from './compass-styles.js';
import { formulaStyles } from './formula-styles.js';
import { graphStyles } from './graph-styles.js';
import { mapStyles } from './map-styles.js';
import { meterStyles } from './meter-styles.js';
import { numberlineStyles } from './numberline-styles.js';
import { stripStyles } from './strip-styles.js';
import { distributionStyles } from './distribution-styles.js';
import { playerStyles } from './player-styles.js';
import { plotStyles } from './plot-styles.js';
import { runwayStyles } from './runway-styles.js';
import { sequenceStyles } from './sequence-styles.js';
import { stepsStyles } from './steps-styles.js';
import { timelineStyles } from './timeline-styles.js';
import { tokensStyles } from './tokens-styles.js';
import { vectorsStyles } from './vectors-styles.js';

const inspector = ".tp-answer-ui-view :is(.unicode, [data-primitive='motion'])";
const readings = `
.tp-answer-ui-view textarea {
  box-sizing: border-box; width: 100%; min-width: 0; resize: vertical;
  font: 500 max(16px, 1em)/1.4 var(--tp-answer-ui-mono-used);
  color: inherit; background: var(--tp-answer-ui-paper-used);
  border: 1px solid var(--tp-answer-ui-field-edge);
  border-radius: var(--ds-radius-sm, 6px); padding: var(--ds-space-2, 8px);
}
.tp-answer-ui-view textarea:disabled { opacity: 1; -webkit-text-fill-color: currentColor; }
${inspector} {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ds-space-3, 12px);
  min-width: 0; flex: 1 1 100%; container-type: inline-size;
}
${inspector} [role='status'] {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ds-space-2, 8px) var(--ds-space-3, 12px);
  font-size: max(13px, 0.9em); color: var(--tp-answer-ui-muted-used);
}
${inspector} [role='status'] b {
  display: block; font-size: 1.2em; line-height: 1.35; color: var(--tp-answer-ui-ink-used);
}
`;

/**
 * The looks of the tags in `parts.ts`, to go after the rules for buttons. They
 * have a module of their own because the package has the whole style sheet as
 * one text, and drawing a tag asks for none of it.
 */
export const localStyles = [
  readings,
  unicodeStyles,
  motionGraphStyles,
  balanceStyles,
  evidenceStyles,
  equationStyles,
  sliceStyles,
  lineageStyles,
  counterexampleStyles,
].join('');

export const tagStyles = [
  codeStyles,
  localStyles,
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
  numberlineStyles,
  stripStyles,
  distributionStyles,
].join('');
