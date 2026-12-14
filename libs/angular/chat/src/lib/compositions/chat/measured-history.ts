import {
  DestroyRef, ElementRef, inject, InjectionToken, Injector, signal,
  type EmbeddedViewRef, type Provider, type TemplateRef, type ViewContainerRef,
} from '@angular/core';
import { ɵsameMessageHistory } from '@threadplane/core';
import type { Message } from '../../agent';
import { ROW_DISCLOSURES, type Disclosure } from '../../primitives/disclosure-state';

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

interface RowSize {
  height: number;
  margin: number;
}

interface Sample extends RowSize {
  characters: number;
  textHeight: number;
  lineHeight: number;
}

// Scale only the wrapping part of prose. Controls and bubble padding have
// fixed costs. One line gives no reliable evidence of characters per line.
function estimateHeight(sample: Sample, characters: number): number {
  const { height, textHeight, lineHeight } = sample;
  if (!sample.characters || !lineHeight || textHeight < 2 * lineHeight ||
      characters === sample.characters) return height;
  return height - textHeight + Math.max(lineHeight, textHeight * characters / sample.characters);
}

interface CachedRow extends RowSize {
  content: string;
  role: Message['role'];
  previous?: Message['role'];
}

class WidthCache {
  readonly rows = new Map<string, CachedRow>();
  readonly estimates = new Map<Message['role'], Sample>();

  lookup(messages: readonly Message[], index: number): CachedRow | undefined {
    const message = messages[index];
    const row = this.rows.get(message.id);
    return row?.content === message.content && row.role === message.role &&
      row.previous === messages[index - 1]?.role ? row : undefined;
  }

  remember(messages: readonly Message[], index: number, size: RowSize): void {
    const { id, content, role } = messages[index];
    this.rows.set(id, { ...size, content, role, previous: messages[index - 1]?.role });
  }
}

class HistoryWindow {
  private messages: readonly Message[] = [];
  private count = 0;
  private start = 0;
  private end = 0;
  // View slots are ordered but may include a focused row or editor outside
  // the viewport. No intervening rows need to be mounted to keep it alive.
  private indices: number[] = [];
  private readonly disclosures = new WeakMap<Message, Disclosure[]>();
  private readonly gaps: HTMLElement[] = [];
  private edges: number[] = [];
  private sizes = new Float64Array();
  private readonly widths = new Map<number, WidthCache>();
  private cache = new WidthCache();
  private anchor?: { row: HTMLElement; y: number; top: number };
  private padding = 0;
  private width = 0;
  private frame = 0;
  private container!: ViewContainerRef;
  private template!: TemplateRef<Context>;
  private answer?: EmbeddedViewRef<Context>;
  private readonly before = document.createElement('div');
  private readonly after = document.createElement('div');
  private observed = new Map<HTMLElement, number>();
  private readonly resize = new ResizeObserver((entries = []) => {
    if (!this.count) return;
    if (this.list.clientWidth !== this.width) return this.reflow();
    if (!this.edges.length) return;
    let changed = false;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const index = this.observed.get(row);
      if (index === undefined) continue;
      const id = this.messages[index].id;
      const height = entry.borderBoxSize?.[0]?.blockSize ?? row.getBoundingClientRect().height;
      if (!height || this.cache.rows.get(id)?.height === height) continue;
      // Disclosure state and late layout can invalidate other widths too.
      for (const cache of this.widths.values()) cache.rows.delete(id);
      const size = this.measure(row, index);
      if (size && this.sizes[index] !== size.height + size.margin) {
        this.sizes[index] = size.height + size.margin;
        changed = true;
      }
    }
    if (changed) this.applySizes();
    else this.update();
  });

  // The inline editor replaces the message element inside an existing view.
  private readonly edits = new MutationObserver(records => {
    for (const record of records) {
      for (const node of [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)]) {
        if ((node as Element).localName === 'chat-message-editor') {
          this.watchRows();
          return;
        }
      }
    }
  });

  constructor(private readonly list: HTMLElement, private readonly follow: () => void) {
    // Corrections below explicitly preserve the reader's position.
    list.style.overflowAnchor = 'none';
    this.resize.observe(list);
    this.edits.observe(list, { childList: true });
    list.addEventListener('keydown', this.onKeydown);
    if (list.parentElement) this.resize.observe(list.parentElement);
    list.parentElement?.addEventListener('scroll', this.update, { passive: true });
    document.fonts?.addEventListener('loadingdone', this.fontsChanged);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.edits.disconnect();
    this.list.removeEventListener('keydown', this.onKeydown);
    this.list.parentElement?.removeEventListener('scroll', this.update);
    document.fonts?.removeEventListener('loadingdone', this.fontsChanged);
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
      this.indices = [];
      this.clearGaps();
      this.start = this.end = 0;
      this.edges = [];
      this.anchor = undefined;
      this.before.remove();
      this.after.remove();
      // Retain measurements across appends, but drop removed or edited rows.
      for (const cache of this.widths.values()) {
        const live = new Set<string>();
        for (let i = 0; i < count; i++) {
          if (cache.lookup(messages, i)) live.add(messages[i].id);
        }
        for (const id of cache.rows.keys()) if (!live.has(id)) cache.rows.delete(id);
        cache.estimates.clear();
      }
      this.mount(count <= 32 ? 0 : count - 16, count);
      // A tail sample's leading assistant is not the transcript's :first-child.
      if (this.start) this.spacer(this.before, 1, this.list.firstChild);
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.reflow());
    } else if (invalid.size) {
      for (const id of invalid) {
        for (const cache of this.widths.values()) cache.rows.delete(id);
      }
      for (let i = 0; i < container.length; i++) {
        if (invalid.has(messages[this.indices[i]].id)) container.get(i)?.detectChanges();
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

  private rows(): HTMLElement[] {
    return Array.from(this.list.querySelectorAll<HTMLElement>(
      ':scope > chat-message, :scope > chat-message-editor',
    ));
  }

  private watchRows(): void {
    // The live response is separate. Its token updates never remeasure history.
    const current = new Map<HTMLElement, number>();
    const rows = this.rows();
    for (let slot = 0; slot < this.indices.length; slot++) {
      const row = rows[slot];
      if (!row) continue;
      current.set(row, this.indices[slot]);
      if (!this.observed.has(row)) this.resize.observe(row, { box: 'border-box' });
    }
    for (const row of this.observed.keys()) if (!current.has(row)) this.resize.unobserve(row);
    this.observed = current;
  }

  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const rows = this.rows();
    const slot = rows.findIndex(node => node.contains(event.target as Node));
    if (slot < 0) return;
    const index = this.indices[slot] ?? this.count;
    if (index >= this.start && (index < this.end || this.end === this.count)) return;
    // Restore the neighbors before the browser computes its native tab order.
    rows[slot].scrollIntoView({ block: 'center', behavior: 'instant' });
    this.update();
  };

  // Each mount of the same immutable history message creates its disclosures
  // in template order. Keep only their overrides, never the views or DOM.
  // A new message object (even with a recycled ID) starts with fresh state.
  private rowInjector(message: Message): Injector | undefined {
    if (message.role !== 'assistant') return undefined;
    let slot = 0;
    return Injector.create({
      providers: [{
        provide: ROW_DISCLOSURES,
        useValue: () => {
          let states = this.disclosures.get(message);
          if (!states) this.disclosures.set(message, states = []);
          return states[slot++] ??= signal<boolean | null>(null);
        },
      }],
    });
  }

  private mount(start: number, end: number): void {
    const rows = this.rows();
    for (let slot = this.indices.length - 1; slot >= 0; slot--) {
      const index = this.indices[slot];
      if (index >= start && index < end) continue;
      const row = rows[slot];
      if (row?.contains(this.list.ownerDocument.activeElement) ||
          row?.localName === 'chat-message-editor') continue;
      this.container.remove(slot);
      this.indices.splice(slot, 1);
    }
    let slot = 0;
    while (this.indices[slot] < start) slot++;
    for (let index = start; index < end; index++, slot++) {
      if (this.indices[slot] === index) continue;
      const context = { $implicit: this.messages[index], index };
      this.container.createEmbeddedView(this.template, context, {
        index: slot, injector: this.rowInjector(context.$implicit),
      }).detectChanges();
      this.indices.splice(slot, 0, index);
    }
    this.start = start;
    this.end = end;
    this.watchRows();
  }

  private readonly fontsChanged = () => {
    this.widths.clear();
    this.reflow();
  };

  private forWidth(width: number): WidthCache {
    const cache = this.widths.get(width) ?? new WidthCache();
    // A drag through many widths must not retain a layout for every pixel.
    this.widths.delete(width);
    this.widths.set(width, cache);
    if (this.widths.size > 3) {
      const oldest = this.widths.keys().next();
      if (!oldest.done) this.widths.delete(oldest.value);
    }
    return cache;
  }

  private measure(row: HTMLElement, index: number): RowSize | undefined {
    const editor = row.localName === 'chat-message-editor';
    const cached = !editor && this.cache.lookup(this.messages, index);
    if (cached) return cached;
    const height = row.getBoundingClientRect().height;
    if (!height) return undefined;
    const margin = parseFloat(getComputedStyle(row).marginTop) || 0;
    const size = { height, margin };
    if (!editor) this.cache.remember(this.messages, index, size);
    return size;
  }

  private rebuildEdges(start: number): void {
    for (let i = start; i < this.count; i++) this.edges[i + 1] = this.edges[i] + this.sizes[i];
  }

  // Only the mounted sample establishes estimates. Keep those estimates stable
  // for this width as the reader moves through different parts of the thread.
  private readonly reflow = () => {
    if (!this.count || !this.list.clientWidth) return;
    cancelAnimationFrame(this.frame);
    this.width = this.list.clientWidth;
    const style = getComputedStyle(this.list);
    this.padding = parseFloat(style.paddingTop) || 0;
    this.cache = this.forWidth(this.width - (parseFloat(style.paddingLeft) || 0) -
      (parseFloat(style.paddingRight) || 0));
    if (!this.container.length) this.mount(Math.max(0, this.count - 16), this.count);
    const rows = this.rows();
    if (rows.length !== this.container.length + Number(!!this.answer)) {
      // Hidden messages don't have a one-to-one row model.
      this.edges = [];
      this.before.remove();
      this.after.remove();
      this.clearGaps();
      this.mount(0, this.count);
      return;
    }
    const estimates = this.cache.estimates;
    for (let i = this.container.length - 1; i >= 0; --i) {
      const index = this.indices[i];
      const size = this.measure(rows[i], index);
      const role = this.messages[index].role;
      if (!size || rows[i].localName === 'chat-message-editor' || estimates.has(role)) continue;
      const body = rows[i].querySelector('.chat-message__bubble, .chat-message__assistant-body');
      const style = body && getComputedStyle(body);
      const textHeight = body && style ? body.getBoundingClientRect().height -
        (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0) : 0;
      estimates.set(role, {
        ...size, characters: this.messages[index].content.length, textHeight,
        lineHeight: style ? parseFloat(style.lineHeight) : 0,
      });
    }
    this.sizes = new Float64Array(this.count);
    this.edges = new Array(this.count + 1);
    this.edges[0] = 0;
    for (let i = 0; i < this.count; i++) {
      const { role, content } = this.messages[i];
      const measured = this.cache.lookup(this.messages, i);
      const sample = estimates.get(role);
      const height = measured?.height ?? (sample ? estimateHeight(sample, content.length) : 100);
      const first = i === 0 && role === 'assistant';
      this.sizes[i] = height + (first ? 0 : measured?.margin ?? sample?.margin ?? 0);
    }
    const editor = rows.findIndex(row => row.localName === 'chat-message-editor');
    if (editor >= 0) {
      const size = this.measure(rows[editor], this.indices[editor]);
      if (size) this.sizes[this.indices[editor]] = size.height + size.margin;
    }
    this.applySizes();
  };

  private applySizes(): void {
    this.rebuildEdges(0);
    this.pad();
    const scroll = this.list.parentElement;
    const anchor = this.anchor;
    // ResizeObserver can beat the scroll event. Only correct the offset
    // while the reader is still at the position that established it.
    if (scroll && anchor?.row.parentElement === this.list && scroll.scrollTop === anchor.top) {
      const y = anchor.row.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      if (Math.abs(y - anchor.y) > 0.5) scroll.scrollTop += y - anchor.y;
      anchor.top = scroll.scrollTop;
    }
    this.follow();
    this.update();
  }

  // Newly mounted rows can invalidate the estimates above the current
  // reading position. Preserve the offset into the first visible row.
  private refineWindow(offset: number, scroll: HTMLElement): boolean {
    const rows = this.rows();
    const index = firstAfter(this.edges, offset);
    const previous = this.edges[index];
    let changed = false;
    for (let i = 0; i < this.container.length; i++) {
      const position = this.indices[i];
      const row = rows[i];
      if (row?.localName !== 'chat-message-editor' && row?.dataset['messageId'] !== this.messages[position].id) continue;
      const size = this.measure(row, position);
      if (!size || size.height + size.margin === this.sizes[position]) continue;
      this.sizes[position] = size.height + size.margin;
      changed = true;
    }
    if (!changed) return false;
    this.rebuildEdges(this.indices[0] ?? 0);
    this.pad();
    scroll.scrollTop += this.edges[index] - previous;
    return true;
  }

  private readonly update = () => {
    const scroll = this.list.parentElement;
    if (!scroll || !this.edges.length || this.list.clientWidth !== this.width) return;
    const top = scroll.getBoundingClientRect().top;
    const atEnd = scroll.scrollTop > 0 && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
    // Recheck coverage when an overestimate left too few rows in view.
    for (let pass = 0; pass < 3; pass++) {
      const offset = top - this.list.getBoundingClientRect().top - this.padding;
      const [start, end] = historyRange(this.edges, offset, scroll.clientHeight);
      if (start === this.start && end === this.end) break;
      this.mount(start, end);
      this.pad();
      const changed = this.refineWindow(offset, scroll);
      if (atEnd) scroll.scrollTop = scroll.scrollHeight;
      if (!changed) break;
      if (pass === 2) this.frame = requestAnimationFrame(this.update);
    }
    // A jump can land in an unmeasured region. Anchor the actual visible
    // element, even if its estimated height was wrong.
    const row = this.rows()
      .find(node => node.getBoundingClientRect().bottom > top);
    // Keep the original fractional offset through successive corrections.
    if (row && row === this.anchor?.row && scroll.scrollTop === this.anchor.top) return;
    this.anchor = row && { row, y: row.getBoundingClientRect().top - top, top: scroll.scrollTop };
  };

  private pad(): void {
    this.spacer(this.before, this.edges[this.indices[0] ?? this.count], this.list.firstChild);
    let gaps = 0;
    const rows = this.rows();
    for (let i = 1; i < this.indices.length; i++) {
      const from = this.indices[i - 1] + 1;
      const to = this.indices[i];
      if (from === to) continue;
      const gap = this.gaps[gaps++] ??= document.createElement('div');
      this.spacer(gap, this.edges[to] - this.edges[from], rows[i]);
    }
    this.clearGaps(gaps);
    const end = this.indices.length ? this.indices[this.indices.length - 1] + 1 : this.count;
    this.spacer(this.after, this.edges[this.count] - this.edges[end], this.container.element.nativeElement);
  }

  private clearGaps(keep = 0): void {
    while (this.gaps.length > keep) this.gaps.pop()?.remove();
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
