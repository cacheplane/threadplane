import { afterNextRender, DestroyRef, ElementRef, inject, InjectionToken, type Provider } from '@angular/core';

export const MEASURED_HISTORY = new InjectionToken<(follow: () => void) => void>('Measured history');

/** Experimental opt-in for the built-in transcript. */
export function ɵprovideMeasuredHistory(): Provider {
  return {
    provide: MEASURED_HISTORY,
    useValue(follow: () => void) {
      const list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      const destroy = inject(DestroyRef);
      afterNextRender(() => destroy.onDestroy(observeHistory(list, follow)));
    },
  };
}

/**
 * Let the browser skip offscreen history only after natural layout. The
 * intrinsic size is the individual content box, excluding margins. Auto
 * then remembers later rendered sizes, including expanded message bodies.
 */
export function observeHistory(list: HTMLElement, follow: () => void): () => void {
  if (typeof ResizeObserver === 'undefined' ||
      typeof MutationObserver === 'undefined' ||
      !globalThis.CSS?.supports('content-visibility', 'auto') ||
      !CSS.supports('contain-intrinsic-block-size', 'auto 1px')) return () => undefined;

  let width: number | undefined;
  const sizes = new ResizeObserver(entries => {
    const frame = entries.find(entry => entry.target === list);
    if (frame) {
      const previous = width;
      width = frame.contentRect.width;
      // Streaming changes the list's height continuously. Only a new
      // wrapping width invalidates the reserved sizes of the other rows.
      if (previous !== undefined && width !== previous) {
        reflow();
        return;
      }
    }
    for (const { target, contentRect } of entries) {
      if (target === list || target.parentElement !== list ||
          !(target instanceof HTMLElement) || contentRect.height <= 0) continue;
      sizes.unobserve(target);
      if (target.dataset['current'] === 'true') continue;
      target.style.containIntrinsicBlockSize = `auto ${contentRect.height}px`;
      target.style.contentVisibility = 'auto';
    }
  });

  function reset(row: HTMLElement): void {
    row.style.contentVisibility = '';
    row.style.containIntrinsicBlockSize = '';
  }

  function observe(node: Node): void {
    if (!(node instanceof HTMLElement) || node.localName !== 'chat-message') return;
    reset(node);
    if (node.dataset['current'] !== 'true') sizes.observe(node);
  }

  function remeasure(): void {
    for (const child of Array.from(list.children)) observe(child);
  }

  // At a new width the browser has reflowed the visible rows only.
  // Find the first visible row before releasing the other reserved sizes.
  function firstVisible(top: number): Element | null {
    const children = list.children;
    let low = 0;
    let high = children.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (children[middle].getBoundingClientRect().bottom <= top) low = middle + 1;
      else high = middle;
    }
    return children.item(low);
  }

  function reflow(): void {
    const scroll = list.parentElement;
    const anchor = scroll && firstVisible(scroll.getBoundingClientRect().top);
    const before = anchor?.getBoundingClientRect().top;
    remeasure();
    if (scroll && anchor && before !== undefined) {
      const offset = anchor.getBoundingClientRect().top - before;
      if (offset) scroll.scrollTop += offset;
    }
    // Use the chat's normal pin and wheel-intent guards. A resize must
    // neither strand a follower nor drag a reader out of history.
    follow();
  }

  // The response anchor moves the completed row into history. Watch
  // direct children only, never the mutations inside streamed Markdown.
  const mounts = new MutationObserver(records => {
    for (const record of records) {
      for (const node of Array.from(record.removedNodes)) {
        if (node instanceof HTMLElement && node.localName === 'chat-message') {
          sizes.unobserve(node);
          reset(node);
        }
      }
      record.addedNodes.forEach(observe);
    }
  });
  sizes.observe(list);
  remeasure();
  mounts.observe(list, { childList: true });
  const fonts = list.ownerDocument.fonts;
  fonts?.addEventListener('loadingdone', reflow);
  return () => {
    fonts?.removeEventListener('loadingdone', reflow);
    mounts.disconnect();
    sizes.disconnect();
  };
}
