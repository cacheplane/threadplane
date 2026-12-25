// libs/angular/chat/src/lib/markdown/views/markdown-citation-reference-host.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { MarkdownCitationReferenceNode } from '@cacheplane/partial-markdown';
import { MarkdownCitationReferenceComponent } from '@threadplane/angular/chat/citations';
import { CitationsResolverService } from '@threadplane/angular/chat/shared';
import { MarkdownAnchorDirective } from './markdown-link.component';

/**
 * The default view for an inline citation marker. The marker, its preview card
 * and the overlay behind it load on demand, with
 * `@threadplane/angular/chat/citations`, the first time a message cites a
 * source; until then the marker's number shows as plain text.
 */
@Component({
  selector: 'chat-md-citation-reference-host',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownCitationReferenceComponent],
  styles: [':host { display: contents; }'],
  template: `
    @if (anchor) {
      <sup [attr.aria-label]="'Citation ' + index()">[{{ index() }}]</sup>
    } @else {
      @defer (on immediate) {
        <chat-md-citation-reference [node]="node()" />
      } @placeholder {
        <span>{{ index() }}</span>
      }
    }
  `,
})
export class MarkdownCitationReferenceHostComponent {
  readonly node = input.required<MarkdownCitationReferenceNode>();
  protected readonly anchor = inject(MarkdownAnchorDirective, { optional: true });
  private readonly resolver = inject(CitationsResolverService, { optional: true });
  protected readonly index = computed(() =>
    this.resolver?.lookup(this.node().refId)()?.citation.index ?? this.node().index
  );
}
