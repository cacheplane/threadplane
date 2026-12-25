// libs/angular/chat/src/lib/markdown/views/markdown-image.component.ts
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import type { MarkdownImageNode } from '@cacheplane/partial-markdown';
import { markdownUrl } from '@threadplane/content/markdown';

/** Renders a markdown image with an accessible fallback when the image fails to load. */
@Component({
  selector: 'chat-md-image',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!failed() && destination(); as src) {
      <img
        [src]="src"
        [alt]="node().alt"
        [attr.title]="node().title || null"
        (error)="failed.set(true)"
      />
    } @else {
      <span class="chat-md-image chat-md-image--broken"
            role="img"
            [attr.aria-label]="node().alt || 'Image unavailable'"
            [attr.title]="node().title || destination() || null">
        <span class="chat-md-image__icon" aria-hidden="true">🖼️</span>
        @if (node().alt) {
          <span class="chat-md-image__alt">{{ node().alt }}</span>
        } @else {
          <span class="chat-md-image__alt">image unavailable</span>
        }
      </span>
    }
  `,
})
export class MarkdownImageComponent {
  readonly node = input.required<MarkdownImageNode>();
  protected readonly destination = computed(() => markdownUrl(this.node().url, 'image'));
  protected readonly failed = linkedSignal({
    source: this.destination,
    computation: () => false,
  });
}
