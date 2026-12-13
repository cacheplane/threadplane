import {
  DestroyRef, ElementRef, inject, InjectionToken,
  type EmbeddedViewRef, type Provider, type TemplateRef, type ViewContainerRef,
} from '@angular/core';
import { ɵsameMessageHistory } from '@threadplane/core';
import type { Message } from '../../agent';

interface Context {
  $implicit: Message;
  index: number;
}

export const MEASURED_HISTORY = new InjectionToken<
  (follow: () => void) => HistoryWindow | undefined
>('Measured history');

/** Experimental opt-in for the built-in transcript. */
export function ɵprovideMeasuredHistory(): Provider {
  return {
    provide: MEASURED_HISTORY,
    useValue(follow: () => void) {
      if (typeof ResizeObserver === 'undefined') return undefined;
      const list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      const history = new HistoryWindow(list, follow);
      inject(DestroyRef).onDestroy(() => history.destroy());
      return history;
    },
  };
}

// Boundary i is the bottom of row i-1, measured from the list content origin.
function firstAfter(edges: readonly number[], y: number): number {
  let low = 0;
  let high = edges.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (edges[mid + 1] <= y) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Half-open range with a viewport of extra content at either end. */
export function historyRange(edges: readonly number[], top: number, height: number): [number, number] {
  const start = firstAfter(edges, top - height);
  const end = firstAfter(edges, top + 2 * height);
  return [start, Math.min(edges.length - 1, end + Number(edges[end] < top + 2 * height))];
}

class HistoryWindow {
  private messages: readonly Message[] = [];
  private count = 0;
  private start = 0;
  private edges: number[] = [];
  private tops: number[] = [];
  private anchor?: { index: number; y: number };
  private padding = 0;
  private width = 0;
  private frame = 0;
  private container!: ViewContainerRef;
  private template!: TemplateRef<Context>;
  private answer?: EmbeddedViewRef<Context>;
  private readonly before = document.createElement('div');
  private readonly after = document.createElement('div');
  private readonly resize = new ResizeObserver(() => {
    if (this.edges.length && this.list.clientWidth !== this.width) this.reflow();
  });

  constructor(private readonly list: HTMLElement, private readonly follow: () => void) {
    this.resize.observe(list);
    list.parentElement?.addEventListener('scroll', this.update, { passive: true });
    document.fonts?.addEventListener('loadingdone', this.reflow);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.list.parentElement?.removeEventListener('scroll', this.update);
    document.fonts?.removeEventListener('loadingdone', this.reflow);
  }

  render(
    messages: readonly Message[], container: ViewContainerRef, response: ViewContainerRef,
    template: TemplateRef<Context>, invalid: Set<string>
  ): void {
    this.container = container;
    this.template = template;
    const last = messages[messages.length - 1];
    const answer = last?.role === 'assistant' ? last : undefined;
    const count = messages.length - Number(!!answer);
    // A first answer can be appended without changing a single history row.
    const same = count === this.count && (ɵsameMessageHistory(this.messages, messages) ||
      messages.slice(0, count).every((m, i) => m === this.messages[i]));
    this.messages = messages;
    this.count = count;
    if (!same) {
      container.clear();
      this.start = 0;
      this.expand();
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.measure());
    } else if (invalid.size) {
      for (let i = 0; i < container.length; i++) {
        if (invalid.has(messages[this.start + i].id)) container.get(i)?.detectChanges();
      }
    }
    if (this.answer && this.answer.context.$implicit.id !== answer?.id) {
      response.clear();
      this.answer = undefined;
    }
    if (answer) {
      this.answer ??= response.createEmbeddedView(template, { $implicit: answer, index: count });
      this.answer.context.$implicit = answer;
      this.answer.context.index = count;
      this.answer.detectChanges();
    }
    invalid.clear();
  }

  private expand(): void {
    this.edges = [];
    this.before.remove();
    this.after.remove();
    this.mount(0, this.count);
  }

  // Retain the intersection, including focused controls in surviving rows.
  private mount(start: number, end: number): void {
    const views = this.container;
    const oldEnd = this.start + views.length;
    const left = Math.max(this.start, start);
    const right = Math.min(oldEnd, end);
    if (left >= right) views.clear();
    else {
      while (this.start + views.length > right) views.remove();
      for (let i = left - this.start - 1; i >= 0; --i) views.remove(i);
    }
    for (let i = start; i < end; i++) {
      if (i === left && left < right) {
        i = right - 1;
        continue;
      }
      const context = { $implicit: this.messages[i], index: i };
      views.createEmbeddedView(this.template, context, i - start).detectChanges();
    }
    this.start = start;
  }

  private measure(): void {
    const rows = Array.from(this.list.querySelectorAll<HTMLElement>(':scope > chat-message'));
    // Leave mixed or hidden history fully mounted.
    if (!this.count || !this.list.clientWidth || rows.length !== this.count + Number(!!this.answer)) return;
    this.width = this.list.clientWidth;
    this.padding = parseFloat(getComputedStyle(this.list).paddingTop);
    const origin = this.list.getBoundingClientRect().top + this.padding;
    const edges = [0];
    const tops = [];
    for (let i = 0; i < this.count; i++) {
      const rect = rows[i].getBoundingClientRect();
      tops.push(rect.top - origin);
      const bottom = rect.bottom - origin;
      if (bottom <= edges[i]) return;
      edges.push(bottom);
    }
    this.edges = edges;
    this.tops = tops;
    this.follow();
    this.update();
  }

  private readonly reflow = () => {
    const scroll = this.list.parentElement;
    if (!scroll || !this.edges.length) return;
    // ResizeObserver fires after the mounted rows have already wrapped at
    // the new width. Use the last stable reading position from the old one.
    const anchor = this.anchor;
    this.expand();
    if (anchor) {
      const row = this.list.children[anchor.index];
      const y = row.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      scroll.scrollTop += y - anchor.y;
    }
    this.measure();
  };

  private readonly update = () => {
    const scroll = this.list.parentElement;
    if (!scroll || !this.edges.length || this.list.clientWidth !== this.width) return;
    const offset = scroll.getBoundingClientRect().top - this.list.getBoundingClientRect().top - this.padding;
    const index = firstAfter(this.edges, offset);
    this.anchor = index < this.count ? { index, y: this.tops[index] - offset } : undefined;
    const [start, end] = historyRange(this.edges, offset, scroll.clientHeight);
    if (start === this.start && end === start + this.container.length) return;
    this.mount(start, end);
    this.spacer(this.before, this.edges[start], this.list.firstChild);
    this.spacer(this.after, this.edges[this.count] - this.edges[end], this.container.element.nativeElement);
  };

  private spacer(node: HTMLElement, size: number, anchor: Node | null): void {
    if (!size) {
      node.remove();
      return;
    }
    node.setAttribute('aria-hidden', 'true');
    // A multi-million-pixel flex basis can round away the fraction.
    node.style.flex = '0 0 ' + Math.floor(size) + 'px';
    node.style.marginBottom = (size % 1) + 'px';
    this.list.insertBefore(node, anchor);
  }
}
