// libs/angular/chat/src/lib/markdown/views/markdown-link.component.ts
import { Component, ChangeDetectionStrategy, computed, Directive, inject, input } from '@angular/core';
import type { MarkdownLinkNode, MarkdownLinkReferenceNode } from '@cacheplane/partial-markdown';
import { markdownUrl } from '@threadplane/content/markdown';
import { MarkdownChildrenComponent } from '../markdown-children.component';

/** Only an accepted link creates an anchor. Its descendants keep their labels but omit controls. */
@Directive({ selector: '[chatMarkdownAnchor]', standalone: true })
export class MarkdownAnchorDirective {}

/** Renders inline and reference links, preserving unresolved references as text. */
@Component({
  selector: 'chat-md-link',
  standalone: true,
  imports: [MarkdownChildrenComponent, MarkdownAnchorDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (destination(); as href) {
      <a chatMarkdownAnchor [href]="href" [attr.title]="node().title || null"><chat-md-children [parent]="node()" /></a>
    } @else {
      <ng-container>{{ suffix() ? '[' : '' }}</ng-container>
      <chat-md-children [parent]="node()" />
      <ng-container>{{ suffix() }}</ng-container>
    }
  `,
})
export class MarkdownLinkComponent {
  readonly node = input.required<MarkdownLinkNode | MarkdownLinkReferenceNode>();
  private readonly anchor = inject(MarkdownAnchorDirective, { optional: true });
  protected readonly destination = computed(() => {
    const node = this.node();
    return this.anchor || (node.type === 'link-reference' && !node.resolved)
      ? undefined
      : markdownUrl(node.url, 'link');
  });
  protected readonly suffix = computed(() => {
    const node = this.node();
    if (node.type !== 'link-reference' || node.resolved) return '';
    if (node.form === 'full') return `][${node.label}]`;
    return node.form === 'collapsed' ? '][]' : ']';
  });
}
