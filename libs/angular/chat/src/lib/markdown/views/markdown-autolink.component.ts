// libs/angular/chat/src/lib/markdown/views/markdown-autolink.component.ts
import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import type { MarkdownAutolinkNode } from '@cacheplane/partial-markdown';
import { markdownUrl } from '@threadplane/content/markdown';
import { MarkdownAnchorDirective } from './markdown-link.component';

/** Preserves the author's label when the parser supplies a protocol for the destination. */
@Component({
  selector: 'chat-md-autolink',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (destination(); as href) {<a [href]="href">{{ node().text }}</a>} @else {<ng-container>{{ node().text }}</ng-container>}`,
})
export class MarkdownAutolinkComponent {
  readonly node = input.required<MarkdownAutolinkNode>();
  private readonly anchor = inject(MarkdownAnchorDirective, { optional: true });
  protected readonly destination = computed(() => this.anchor ? undefined : markdownUrl(this.node().url, 'link'));
}
