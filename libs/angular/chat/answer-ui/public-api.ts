// Internal: what `<chat>` needs to show interactive blocks.
// Chat loads this entry point the first time it shows an assistant message
// that names the block language and that the application accepts, so an
// application whose answers are Markdown and ordinary code, or that turned
// the blocks off, never downloads the parts tracker, the fence scanner or the
// block host. Not a public API.
//
// It imports nothing from `@threadplane/angular/chat`, and no Markdown parser
// or parts tracker: chat hands it those. A bundler writes this entry point's
// chunk for every application that can reach chat, and whatever the chunk
// imports is then in that application's first download.
export { answerUiRow as ɵanswerUiRow } from './src/row';
export type {
  AnswerUiItem as ɵAnswerUiItem,
  AnswerUiParts as ɵAnswerUiParts,
  AnswerUiRow as ɵAnswerUiRow,
  OwnedAnswerUi as ɵOwnedAnswerUi,
  PlacedAnswerUi as ɵPlacedAnswerUi,
} from './src/row';
export type { RanBlocks as ɵRanBlocks } from './src/part.component';
