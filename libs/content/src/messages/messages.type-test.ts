import { createMessageContent, type MessageRow } from './index.js';
const content = createMessageContent();
declare const row: MessageRow;
// @ts-expect-error Rows are readonly.
row.id = 'changed';
// @ts-expect-error Reasoning snapshots are readonly.
row.reasoning = undefined;
if (row.reasoning) {
  // @ts-expect-error Owned document text is readonly.
  row.reasoning.document.content = 'changed';
}
// @ts-expect-error project requires a snapshot.
content.project();
content.dispose();

import type { Message as PresentedMessage } from '@threadplane/core';
import type {
  MarkdownDocument as PresentedDocument,
  MarkdownSnapshot as PresentedMarkdown,
} from '../markdown/index.js';
import {
  a2uiMarker,
  classifyMessageContent,
  interactiveEligible,
  interactiveLimits,
  loadMessageParts,
  presentMessage,
  renderableSpec,
  type ContentClassification,
  type InteractiveAnswerPart,
  type InteractivePart,
  type MessageContentOptions,
  type MessagePart,
  type MessageParts,
  type MessagePresentation,
} from './index.js';
import {
  createMessageParts,
  interactiveAnswerBlocks,
} from '../message-parts/index.js';
import * as presentationEntry from './index.js';
type PresentationEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends <
  T
>() => T extends B ? 1 : 2
  ? true
  : false;
type PresentationAssert<T extends true> = T;
export type ContentClassificationContract = PresentationAssert<
  PresentationEqual<
    ContentClassification,
    | { readonly kind: 'pending' }
    | { readonly kind: 'markdown' }
    | { readonly kind: 'json-render'; readonly settled: boolean }
    | { readonly kind: 'a2ui'; readonly source: string }
  >
>;
export type ClassifyMessageContentContract = PresentationAssert<
  PresentationEqual<
    typeof classifyMessageContent,
    (content: string, phase: 'streaming' | 'complete') => ContentClassification
  >
>;
export type A2uiMarkerContract = PresentationAssert<
  PresentationEqual<typeof a2uiMarker, () => string>
>;
export type RenderableSpecContract = PresentationAssert<
  PresentationEqual<typeof renderableSpec, (value: unknown) => boolean>
>;
export type InteractiveLimitsContract = PresentationAssert<
  PresentationEqual<
    typeof interactiveLimits,
    () => {
      readonly language: 'threadplane-ui-v1';
      readonly blocks: 4;
      readonly messageUnits: 65536;
    }
  >
>;
export type InteractiveEligibleContract = PresentationAssert<
  PresentationEqual<
    typeof interactiveEligible,
    (message: PresentedMessage) => boolean
  >
>;
export type InteractivePartContract = PresentationAssert<
  PresentationEqual<
    InteractivePart,
    {
      readonly type: 'interactive';
      readonly key: string;
      readonly index: number;
      readonly position: number;
      readonly epoch: number;
      readonly source: string;
      readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
      readonly reason?: 'unclosed' | 'limit' | 'delivery';
    }
  >
>;
export type MessagePartContract = PresentationAssert<
  PresentationEqual<
    MessagePart,
    | {
        readonly type: 'markdown';
        readonly key: string;
        readonly markdown: PresentedMarkdown;
      }
    | {
        readonly type: 'json-render';
        readonly key: string;
        readonly source: string;
        readonly settled: boolean;
      }
    | { readonly type: 'a2ui'; readonly key: string; readonly source: string }
    | InteractivePart
  >
>;
export type MessagePartsContract = PresentationAssert<
  PresentationEqual<
    MessageParts,
    {
      update(
        markdown: PresentedMarkdown,
        message: PresentedMessage,
        authorized: boolean
      ): readonly MessagePart[];
      prose?(
        content: string,
        parts: readonly InteractivePart[]
      ): string | undefined;
    }
  >
>;
export type CreateMessagePartsContract = PresentationAssert<
  PresentationEqual<typeof createMessageParts, () => MessageParts>
>;
export type MessagePresentationContract = PresentationAssert<
  PresentationEqual<
    MessagePresentation,
    {
      readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
      readonly placement: 'message' | 'inline';
      readonly parts: readonly MessagePart[];
      readonly surface: boolean;
      readonly copyText: string;
    }
  >
>;
export type PresentMessageContract = PresentationAssert<
  PresentationEqual<
    typeof presentMessage,
    (
      message: PresentedMessage,
      markdown: PresentedMarkdown,
      parts?: MessageParts
    ) => MessagePresentation
  >
>;
export type RowPresentationContract = PresentationAssert<
  PresentationEqual<MessageRow['presentation'], MessagePresentation>
>;
export type InteractiveOptionContract = PresentationAssert<
  PresentationEqual<
    MessageContentOptions['interactive'],
    ((message: PresentedMessage) => boolean) | undefined
  >
>;
export type InteractiveAnswerBlocksContract = PresentationAssert<
  PresentationEqual<
    ReturnType<typeof interactiveAnswerBlocks>,
    ReadonlyMap<number, InteractiveAnswerPart>
  >
>;
export type InteractiveAnswerPartContract = PresentationAssert<
  PresentationEqual<
    InteractiveAnswerPart,
    Omit<InteractivePart, 'key' | 'epoch'>
  >
>;
declare const presentedDocument: PresentedDocument;
interactiveAnswerBlocks(presentedDocument, row.markdown.root?.children ?? []);
createMessageContent({ interactive: (message) => message.role === 'assistant' });
// @ts-expect-error The prototype option was replaced by `interactive`.
createMessageContent({ interactiveAnswers: () => true });
// @ts-expect-error Rows no longer carry `parts`; read `presentation.parts`.
void row.parts;
// @ts-expect-error The presentation is readonly.
row.presentation.surface = true;
// @ts-expect-error Parts are readonly.
row.presentation.parts.push(row.presentation.parts[0]);
for (const part of row.presentation.parts) {
  // @ts-expect-error Every part has a readonly key.
  part.key = 'changed';
  if (part.type === 'interactive') {
    const epoch: number = part.epoch;
    void epoch;
    const position: number = part.position;
    void position;
    // @ts-expect-error The position is readonly.
    part.position = 0;
    // @ts-expect-error Interactive parts carry source, not a Markdown snapshot.
    void part.markdown;
  } else if (part.type === 'markdown') {
    const slice: PresentedMarkdown = part.markdown;
    void slice;
    // @ts-expect-error Markdown parts have no source.
    void part.source;
  } else if (part.type === 'json-render') {
    const settled: boolean = part.settled;
    void settled;
  } else {
    const kind: 'a2ui' = part.type;
    void kind;
  }
}
// @ts-expect-error Classification needs the delivery phase.
classifyMessageContent('{}');
// @ts-expect-error The phase is streaming or complete.
classifyMessageContent('{}', 'closed');
// @ts-expect-error A spec check needs a value.
renderableSpec();
// @ts-expect-error A presentation has no format options.
presentMessage(row.message, row.markdown, undefined, { formats: ['a2ui'] });
// @ts-expect-error Limits are readonly.
interactiveLimits().blocks = 5;
// @ts-expect-error Eligibility is decided from a message.
interactiveEligible('assistant');
// @ts-expect-error The tracker needs the application's decision.
createMessageParts().update(row.markdown, row.message);
// @ts-expect-error A presentation needs the Markdown snapshot.
presentMessage(row.message);
// The tracker and the locator are values of the message-parts entry only, so
// this entry never puts them in an application's initial JavaScript.
// @ts-expect-error createMessageParts is exported by message-parts.
void presentationEntry.createMessageParts;
// @ts-expect-error interactiveAnswerBlocks is exported by message-parts.
void presentationEntry.interactiveAnswerBlocks;
export type LoadMessagePartsContract = PresentationAssert<
  PresentationEqual<typeof loadMessageParts, () => Promise<() => MessageParts>>
>;
// A projector takes the tracker either entry makes, and nothing else.
createMessageContent({ interactive: () => true, parts: createMessageParts });
void loadMessageParts().then((parts) => createMessageContent({ parts }));
// @ts-expect-error `parts` makes a tracker; it is not one.
createMessageContent({ parts: createMessageParts() });
// The projector reports the tracker's arrival; a hand-written one need not.
export type MessageContentSubscribeContract = PresentationAssert<
  PresentationEqual<
    ReturnType<typeof createMessageContent>['subscribe'],
    ((listener: () => void) => () => void) | undefined
  >
>;
// @ts-expect-error The prototype splitter was removed.
void presentationEntry.interactiveMessageParts;
// @ts-expect-error The language is read from interactiveLimits().
void presentationEntry.interactiveAnswerLanguage;

import type { Citation as DisplayCitation } from '@threadplane/core';
import type {
  CitationTypeIcon,
  CitationTypeMeta,
  CitationImageVisual,
  CitationTypeIconVisual,
  CitationMonogramVisual,
  CitationSourceVisual,
} from './index.js';
type CitationDisplayEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends <
  T
>() => T extends B ? 1 : 2
  ? true
  : false;
type CitationDisplayAssert<T extends true> = T;
export type CitationTypeIconContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationTypeIcon,
    'web' | 'file' | 'app' | 'memory' | 'generic'
  >
>;
export type CitationTypeMetaContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationTypeMeta,
    {
      readonly type: string;
      readonly label: string | null;
      readonly icon: CitationTypeIcon;
      readonly tone: CitationTypeIcon;
      readonly isKnown: boolean;
    }
  >
>;
export type CitationImageVisualContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationImageVisual,
    { readonly kind: 'image'; readonly iconUrl: string }
  >
>;
export type CitationTypeIconVisualContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationTypeIconVisual,
    {
      readonly kind: 'type-icon';
      readonly icon: CitationTypeIcon;
      readonly tone: CitationTypeIcon;
      readonly label: string | null;
    }
  >
>;
export type CitationMonogramVisualContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationMonogramVisual,
    {
      readonly kind: 'monogram';
      readonly monogram: string;
      readonly color: string;
    }
  >
>;
export type CitationSourceVisualContract = CitationDisplayAssert<
  CitationDisplayEqual<
    CitationSourceVisual,
    CitationImageVisual | CitationTypeIconVisual | CitationMonogramVisual
  >
>;
export type DeriveDomainContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').deriveDomain,
    (url?: string) => string | null
  >
>;
export type DeriveSourceTypeContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').deriveSourceType,
    (citation: DisplayCitation) => string
  >
>;
export type DeriveMonogramContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').deriveMonogram,
    (citation: DisplayCitation) => string
  >
>;
export type MonogramHueContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').monogramHue,
    (seed: string) => number
  >
>;
export type FormatPublishedContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').formatPublished,
    (value?: string | number | Date) => string | null
  >
>;
export type MonogramColorContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').monogramColor,
    (citation: DisplayCitation) => string
  >
>;
export type CitationTypeMetaFunctionContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').citationTypeMeta,
    (citation: DisplayCitation) => CitationTypeMeta
  >
>;
export type CitationTypeLabelContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').citationTypeLabel,
    (citation: DisplayCitation) => string | null
  >
>;
export type CitationSourceVisualFunctionContract = CitationDisplayAssert<
  CitationDisplayEqual<
    typeof import('./index.js').citationSourceVisual,
    (citation: DisplayCitation) => CitationSourceVisual
  >
>;

import {
  deriveDomain,
  deriveSourceType,
  deriveMonogram,
  monogramHue,
  formatPublished,
  monogramColor,
  citationTypeMeta,
  citationTypeLabel,
  citationSourceVisual,
} from './index.js';
declare const displayCitation: DisplayCitation;
const meta = citationTypeMeta(displayCitation);
// @ts-expect-error Metadata records are readonly.
meta.type = 'changed';
const visual = citationSourceVisual(displayCitation);
if (visual.kind === 'image') {
  const image: CitationImageVisual = visual;
  // @ts-expect-error Image descriptors are readonly.
  image.iconUrl = 'changed';
  // @ts-expect-error Image descriptors do not have monograms.
  void visual.monogram;
} else if (visual.kind === 'type-icon') {
  const icon: CitationTypeIconVisual = visual;
  // @ts-expect-error Type icon descriptors are readonly.
  icon.label = null;
  // @ts-expect-error Type icons do not have image URLs.
  void visual.iconUrl;
} else {
  const monogram: CitationMonogramVisual = visual;
  // @ts-expect-error Monogram descriptors are readonly.
  monogram.color = 'changed';
  // @ts-expect-error Monograms do not have type icons.
  void visual.icon;
}
// @ts-expect-error Domain input must be a URL string.
deriveDomain(12);
// @ts-expect-error Publication accepts dates, numbers and strings only.
formatPublished({});
// @ts-expect-error Hue requires a string.
monogramHue();
for (const helper of [
  deriveSourceType,
  deriveMonogram,
  monogramColor,
  citationTypeMeta,
  citationTypeLabel,
  citationSourceVisual,
]) {
  // @ts-expect-error Citation helpers require a Citation.
  helper('source');
}
