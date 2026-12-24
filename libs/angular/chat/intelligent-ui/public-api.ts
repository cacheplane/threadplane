// Internal: what `<chat [intelligentUi]>` needs to show interactive blocks.
// Chat loads this entry point the first time a chat that has a renderer shows
// an assistant message that names the block language and that the
// application accepts, so an application whose answers are Markdown and
// ordinary code never downloads the parts tracker, the fence scanner or the
// block host. Not a public API.
//
// It imports nothing from `@threadplane/angular/chat`, and no Markdown parser
// or parts tracker: chat hands it those. A bundler writes this entry point's
// chunk for every application that can reach chat, and whatever the chunk
// imports is then in that application's first download.
export { intelligentUiRow as ɵintelligentUiRow } from './src/row';
export type {
  IntelligentUiItem as ɵIntelligentUiItem,
  IntelligentUiParts as ɵIntelligentUiParts,
  IntelligentUiRow as ɵIntelligentUiRow,
  OwnedIntelligentUi as ɵOwnedIntelligentUi,
  PlacedIntelligentUi as ɵPlacedIntelligentUi,
} from './src/row';
