'use client';

// Headless.
export {
  useAnswer,
  usePartAnswer,
  type PartAnswerOptions,
} from './react-hooks.js';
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
  AnswerView,
  IntelligentAnswer,
  type AnswerComponents,
  type AnswerViewProps,
  type IntelligentAnswerProps,
} from './view/react.js';
export type { RangeControl } from './view/range.js';
export type { AnswerLabels } from './view/labels.js';
// For a Content Security Policy that forbids inline styles.
export { answerStyles, installAnswerStyles } from './view/styles.js';
// Stock chat.
export {
  intelligentUi,
  type IntelligentUiLabels,
  type IntelligentUiOptions,
  type IntelligentUiPartProps,
  type IntelligentUiSlot,
} from './react-chat.js';
export {
  createAnswerSettings,
  type AnswerBlockSettings,
  type AnswerControl,
  type AnswerSettings,
} from './settings.js';
