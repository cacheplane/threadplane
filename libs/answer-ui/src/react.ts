'use client';

// Headless.
export type { AnswerUiSources, TraceField } from './api.js';
export {
  useAnswerUi,
  useAnswerUiPart,
  type AnswerUiPartOptions,
} from './react-hooks.js';
export type { InputRejection } from './api.js';
export type { AnswerUiPart } from './part-feed.js';
export type {
  AnswerUiBindingOptions,
  AnswerUiEvent,
  AnswerUiSource,
  AnswerUiSnapshot,
  AnswerUiActions,
  WorkerPolicy,
} from './binding.js';
// For a renderer of your own: what to send for an item of a view.
export {
  viewChange,
  viewChart,
  viewEnter,
  viewKey,
  viewPointer,
  viewText,
  type PointerPhase,
} from './view-input.js';
export type {
  AnswerUiNode,
  Frame,
  InputValue,
  TextEdit,
  ViewItem,
} from './api.js';
// Composable and ready-made.
export {
  AnswerUiView,
  AnswerUiBlock,
  type AnswerUiComponents,
  type AnswerUiViewProps,
  type AnswerUiBlockProps,
} from './view/react.js';
export type { RangeControl } from './view/range.js';
export type { AnswerUiLabels } from './view/labels.js';
// For a Content Security Policy that forbids inline styles.
export { answerUiStyles, installAnswerUiStyles } from './view/styles.js';
// Stock chat.
export {
  answerUi,
  type AnswerUiSlotLabels,
  type AnswerUiOptions,
  type AnswerUiSlotProps,
  type AnswerUiSlot,
} from './react-chat.js';
export {
  createAnswerUiSettings,
  type AnswerUiBlockSettings,
  type AnswerUiControl,
  type AnswerUiControlKind,
  type AnswerUiRendered,
  type AnswerUiSettings,
  type AnswerUiTurn,
} from './settings.js';
