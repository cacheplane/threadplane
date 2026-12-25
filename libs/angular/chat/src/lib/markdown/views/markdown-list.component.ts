// libs/angular/chat/src/lib/markdown/views/markdown-list.component.ts
import { Component, ChangeDetectionStrategy, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { MarkdownListNode } from '@cacheplane/partial-markdown';
import { MarkdownChildrenComponent } from '../markdown-children.component';
import { MARKDOWN_VIEW_REGISTRY } from '../markdown-view-registry';
import { MarkdownListItemComponent, MarkdownNativeListItemComponent } from './markdown-list-item.component';

/** Renders an ordered or unordered markdown list, preserving its optional starting number. */
@Component({
  selector: 'chat-md-list',
  standalone: true,
  imports: [MarkdownChildrenComponent, MarkdownNativeListItemComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (node().ordered) {
      <ol [attr.start]="node().start ?? null"><ng-container [ngTemplateOutlet]="items" /></ol>
    } @else {
      <ul><ng-container [ngTemplateOutlet]="items" /></ul>
    }
    <ng-template #items>
      @if (nativeItems) {
        @for (item of node().children; track $index) {
          <li chatMarkdownListItem [node]="item"></li>
        }
      } @else {
        <chat-md-children [parent]="node()" />
      }
    </ng-template>
  `,
})
export class MarkdownListComponent {
  readonly node = input.required<MarkdownListNode>();
  // Native li hosts keep the list structure intact. A replacement still owns its own markup.
  private readonly itemView = inject(MARKDOWN_VIEW_REGISTRY)['list-item'];
  protected readonly nativeItems =
    (typeof this.itemView === 'function' ? this.itemView : this.itemView?.component) === MarkdownListItemComponent;
}
