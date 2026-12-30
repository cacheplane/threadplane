import { createRoot, type Root } from 'react-dom/client';
import type { ReactNode } from 'react';

// The landing pages own selection and navigation. Mount only the SDK views
// from the same linked builds as the docs galleries.
export function registerPreview(
  tag: string,
  render: (host: HTMLElement) => ReactNode,
  attributes: string[] = []
) {
  if (customElements.get(tag)) return;
  customElements.define(
    tag,
    class extends HTMLElement {
      private root?: Root;
      static observedAttributes = ['data-framework', ...attributes];
      attributeChangedCallback() {
        this.root?.render(render(this));
      }
      connectedCallback() {
        if (this.root) return;
        this.root = createRoot(this);
        this.root.render(render(this));
      }
      disconnectedCallback() {
        queueMicrotask(() => {
          if (this.isConnected) return;
          this.root?.unmount();
          this.root = undefined;
        });
      }
    }
  );
}
