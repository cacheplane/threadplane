// Headless.
export {
  injectAnswer,
  injectPartAnswer,
  type AnswerSignals,
  type PartAnswerOptions,
} from './angular-inject.js';
export type { InteractivePart } from './part-feed.js';
export type {
  AnswerBindingOptions,
  AnswerSource,
  AnswerSnapshot,
  AnswerActions,
  WorkerPolicy,
} from './binding.js';
// Composable and ready-made.
export {
  AnswerViewComponent,
  IntelligentAnswerComponent,
  type AnswerComponents,
  type AnswerRange,
} from './view/angular.js';
export type { RangeControl } from './view/range.js';
export type { AnswerLabels } from './view/labels.js';
// For a Content Security Policy that forbids inline styles.
export { answerStyles, installAnswerStyles } from './view/styles.js';
// Stock chat.
export {
  intelligentUiRenderer,
  type IntelligentUiRenderer,
  type IntelligentUiRendererOptions,
} from './angular-chat.js';
export {
  createAnswerSettings,
  type AnswerBlockSettings,
  type AnswerControl,
  type AnswerSettings,
} from './settings.js';
