import { Directive, input, type Signal } from '@angular/core';
import type { ContentClassifier } from '../../streaming/content-classifier';
import type { StreamingMarkdownDocument } from '../../streaming/streaming-markdown.component';
import type { ɵOwnedIntelligentUi } from '@threadplane/angular/chat/intelligent-ui';

/** Private composition-to-body bridge; raw message inputs remain independent. */
export interface OwnedMarkdownContext {
  readonly classifier: Signal<ContentClassifier>;
  readonly content: Signal<string>;
  readonly document: Signal<StreamingMarkdownDocument | null>;
  /** Set only for an authorized message that has interactive blocks. */
  readonly interactive?: Signal<ɵOwnedIntelligentUi | undefined>;
}

@Directive({ selector: 'chat-message[chatOwnedMarkdownContext]', standalone: true })
export class OwnedMarkdownContextDirective {
  readonly context = input.required<OwnedMarkdownContext>({ alias: 'chatOwnedMarkdownContext' });
}
