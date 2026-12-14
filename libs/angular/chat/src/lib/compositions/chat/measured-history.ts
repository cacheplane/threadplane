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
  private sizes = new Float64Array();
  private margins = new Float64Array();
  private known = new Uint8Array();
  private cursor = 0;
  private batch?: ReturnType<typeof setTimeout>;
  private anchor?: { row: HTMLElement; y: number; top: number };
  private padding = 0;
  private width = 0;
  private frame = 0;
  private container!: ViewContainerRef;
  private template!: TemplateRef<Context>;
  private answer?: EmbeddedViewRef<Context>;
  private readonly before = document.createElement('div');
  private readonly after = document.createElement('div');
  private readonly resize = new ResizeObserver(() => {
    if (this.count && this.list.clientWidth !== this.width) this.reflow();
    else if (this.edges.length) this.update();
  });

  constructor(private readonly list: HTMLElement, private readonly follow: () => void) {
    // Corrections below explicitly preserve the reader's position.
    list.style.overflowAnchor = 'none';
    this.resize.observe(list);
    if (list.parentElement) this.resize.observe(list.parentElement);
    list.parentElement?.addEventListener('scroll', this.update, { passive: true });
    document.fonts?.addEventListener('loadingdone', this.reflow);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.batch);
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
      messages.every((m, i) => i === count || m === this.messages[i]));
    this.messages = messages;
    this.count = count;
    if (!same) {
      container.clear();
      this.start = 0;
      clearTimeout(this.batch);
      this.edges = [];
      this.anchor = undefined;
      this.before.remove();
      this.after.remove();
      this.list.removeAttribute('data-measuring');
      this.mount(count <= 32 ? 0 : count - 16, count);
      // A tail sample's leading assistant is not the transcript's :first-child.
      if (this.start) this.spacer(this.before, 1, this.list.firstChild);
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.reflow());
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

  private readRow(row: HTMLElement, index: number): void {
    const height = row.getBoundingClientRect().height;
    if (!height) return;
    const margin = parseFloat(getComputedStyle(row).marginTop) || 0;
    this.sizes[index] = height + margin;
    this.margins[index] = margin;
    this.known[index] = 1;
  }

  // Seed estimates from actual rows in the viewport at this wrapping width.
  // Keep the previous logical anchor, since the browser has already rewrapped
  // the mounted rows by the time ResizeObserver fires.
  private readonly reflow = () => {
    if (!this.count || !this.list.clientWidth) return;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.batch);
    this.width = this.list.clientWidth;
    this.padding = parseFloat(getComputedStyle(this.list).paddingTop) || 0;
    if (!this.container.length) this.mount(Math.max(0, this.count - 16), this.count);
    this.sizes = new Float64Array(this.count);
    this.margins = new Float64Array(this.count);
    this.known = new Uint8Array(this.count);
    this.edges = new Array(this.count + 1);
    this.edges[0] = 0;
    const samples = new Map<Message['role'], number>();
    const rows = this.list.querySelectorAll<HTMLElement>(':scope > chat-message');
    if (rows.length !== this.container.length + Number(!!this.answer)) {
      // Hidden messages and inline editors don't have a one-to-one row model.
      this.edges = [];
      this.before.remove();
      this.after.remove();
      this.mount(0, this.count);
      this.list.removeAttribute('data-measuring');
      return;
    }
    for (let i = 0; i < this.container.length; i++) {
      const index = this.start + i;
      this.readRow(rows[i], index);
      if (this.known[index]) samples.set(this.messages[index].role, index);
    }
    for (let i = 0; i < this.count; i++) {
      if (this.known[i]) continue;
      const sample = samples.get(this.messages[i].role);
      const height = sample === undefined ? 100 : this.sizes[sample];
      const margin = sample === undefined ? 0 : this.margins[sample];
      const first = !i && this.messages[i].role === 'assistant';
      this.sizes[i] = first ? height - margin : height;
      this.margins[i] = first ? 0 : margin;
    }
    this.cursor = 0;
    this.correct(true);
    if (this.known.includes(0)) {
      this.list.dataset['measuring'] = 'true';
      this.batch = setTimeout(this.refine, 0);
    } else this.list.removeAttribute('data-measuring');
  };

  // Measure a small group with the real row template and inherited styles.
  // A separate, non-scrolling box keeps probes out of the transcript and
  // removes the precision loss of reading rects millions of pixels offscreen.
  private readonly refine = () => {
    const parent = this.list.parentElement;
    if (!parent || !this.list.clientWidth) return;
    if (this.width !== this.list.clientWidth) return this.reflow();
    const probe = this.list.cloneNode(false) as HTMLElement;
    probe.removeAttribute('id');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;inset:0 auto auto 0;visibility:hidden;pointer-events:none;' +
      'overflow:hidden;contain:strict;height:1px;width:' + this.width + 'px';
    // Preserve the assistant :first-child exception only for row zero.
    if (this.cursor || this.known[0]) probe.append(document.createElement('div'));
    const views: EmbeddedViewRef<Context>[] = [];
    const start = performance.now();
    parent.append(probe);
    try {
      const pending: number[] = [];
      while (this.cursor < this.count && pending.length < 24) {
        const index = this.cursor++;
        if (this.known[index]) continue;
        const view = this.template.createEmbeddedView({ $implicit: this.messages[index], index });
        views.push(view);
        view.detectChanges();
        probe.append(...view.rootNodes);
        pending.push(index);
        if (performance.now() - start >= 4) break;
      }
      const rows = probe.querySelectorAll<HTMLElement>(':scope > chat-message');
      if (rows.length === pending.length) {
        pending.forEach((index, i) => this.readRow(rows[i], index));
      }
    } finally {
      probe.remove();
      for (const view of views) view.destroy();
    }
    if (this.cursor === this.count) {
      this.correct();
      this.list.removeAttribute('data-measuring');
    } else {
      if (this.cursor % 256 < views.length) this.correct();
      this.batch = setTimeout(this.refine, 0);
    }
  };

  private correct(reflow = false): void {
    const scroll = this.list.parentElement;
    if (!scroll) return;
    // The scroll position changes before its event is delivered. Never let
    // a pending measurement undo a new wheel gesture or scrollbar jump.
    if (!reflow && this.anchor?.top !== scroll.scrollTop) this.update();
    const atBottom = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
    for (let i = 0; i < this.count; i++) this.edges[i + 1] = this.edges[i] + this.sizes[i];
    this.pad();
    const anchor = this.anchor;
    if (!reflow && atBottom) {
      scroll.scrollTop = scroll.scrollHeight;
    } else if (anchor?.row.parentElement === this.list) {
      const y = anchor.row.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      if (Math.abs(y - anchor.y) > 0.5) scroll.scrollTop += y - anchor.y;
      anchor.top = scroll.scrollTop;
    }
    if (reflow) this.follow();
    this.update();
  }

  private readonly update = () => {
    const scroll = this.list.parentElement;
    if (!scroll || !this.edges.length || this.list.clientWidth !== this.width) return;
    const top = scroll.getBoundingClientRect().top;
    const offset = top - this.list.getBoundingClientRect().top - this.padding;
    const [start, end] = historyRange(this.edges, offset, scroll.clientHeight);
    if (start !== this.start || end !== start + this.container.length) {
      this.mount(start, end);
      this.pad();
    }
    // A jump can land in an unmeasured region. Anchor the actual visible
    // element, even if its estimated height was wrong.
    const row = Array.from(this.list.querySelectorAll<HTMLElement>(':scope > chat-message'))
      .find(node => node.getBoundingClientRect().bottom > top);
    // Keep the original fractional offset through successive corrections.
    if (row && row === this.anchor?.row && scroll.scrollTop === this.anchor.top) return;
    this.anchor = row && { row, y: row.getBoundingClientRect().top - top, top: scroll.scrollTop };
  };

  private pad(): void {
    this.spacer(this.before, this.edges[this.start], this.list.firstChild);
    const end = this.start + this.container.length;
    this.spacer(this.after, this.edges[this.count] - this.edges[end], this.container.element.nativeElement);
  }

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
