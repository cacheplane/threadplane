// libs/angular/chat/src/lib/markdown/markdown-children.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  inject,
  input,
  computed,
  Type,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import type { ViewRegistry } from '@threadplane/angular/render';
import type { MarkdownNode } from '@cacheplane/partial-markdown';
import { MARKDOWN_VIEW_REGISTRY } from './markdown-view-registry';
import type { ɵIntelligentUiItem, ɵOwnedIntelligentUi, ɵPlacedIntelligentUi } from '@threadplane/angular/chat/intelligent-ui';

/**
 * Recursively dispatches a parent node's children through the markdown view
 * registry. Each child's `type` is looked up in the registry; the resolved
 * component is rendered with `[node]` bound to that child.
 *
 * Position-stable: tracking by index avoids NG0956 re-creation warnings that
 * occur when the markdown pipeline re-parses content on every stream delta,
 * producing new child object references even for unchanged nodes. An
 * interactive block of an authorized message is the exception: it is tracked
 * by its part key, so its renderer survives a streaming update and is
 * replaced with its epoch. A withheld fence keeps its position and renders
 * nothing. What places the blocks loads on demand; see `interactive`.
 */
@Component({
  selector: 'chat-md-children',
  standalone: true,
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (item of items(); track key($index, item)) {
      @if (item) {
        @let block = placed(item);
        @let comp = block ? block.host : resolve(node(item));
        @if (comp) {
          <ng-container *ngComponentOutlet="comp; inputs: block ? block.inputs : { node: item }" />
        }
      }
    }
  `,
})
export class MarkdownChildrenComponent {
  readonly parent = input.required<MarkdownNode>();
  /** @internal The interactive blocks of an authorized message; set on the root only. */
  readonly interactive = input<ɵOwnedIntelligentUi>();
  private readonly registry = inject<ViewRegistry>(MARKDOWN_VIEW_REGISTRY);

  protected readonly children = computed<readonly MarkdownNode[]>(() => {
    const p = this.parent();
    return 'children' in p && Array.isArray((p as { children?: MarkdownNode[] }).children)
      ? ((p as { children: MarkdownNode[] }).children as readonly MarkdownNode[])
      : [];
  });

  protected readonly items = computed<readonly ɵIntelligentUiItem[]>(() => {
    const children = this.children();
    return this.interactive()?.place(children) ?? children;
  });

  // The key comes from the item itself: Angular asks for the key of a live
  // view again with its old item, so a key read from current state would
  // match a replaced block to its predecessor.
  protected key(index: number, item: ɵIntelligentUiItem): string | number {
    return this.placed(item)?.key ?? index;
  }

  protected placed(item: ɵIntelligentUiItem): ɵPlacedIntelligentUi | undefined {
    return item && 'host' in item ? item : undefined;
  }

  protected node(item: ɵIntelligentUiItem): MarkdownNode {
    return item as MarkdownNode;
  }

  protected resolve(child: MarkdownNode): Type<unknown> | null {
    const entry = this.registry[child.type];
    if (!entry) return null;
    // ViewRegistry entries are either a bare Type or { component, fallback? }.
    return typeof entry === 'function' ? entry : entry.component;
  }
}
