import {
  DestroyRef, ElementRef, inject, InjectionToken, Injector, signal,
  type EmbeddedViewRef, type Provider, type TemplateRef, type ViewContainerRef,
} from '@angular/core';
import { findRow, requireRow, rowAt } from '../../agent/rows';
import { ɵcontinuesReasoning, ɵonlyTailChanged, type ɵMessageReader } from '@threadplane/core';
import type { Agent, Message } from '../../agent';
import type { ChatTranscriptComponent } from './chat-transcript.component';

type ChatContext = ChatTranscriptComponent['chat'];
import { ROW_DISCLOSURES, type Disclosure } from '../../primitives/disclosure-state';

function sameRows(previous: ɵMessageReader, next: ɵMessageReader, count: number): boolean {
  for (let i = 0; i < count; i++) {
    if (previous.at(i) !== next.at(i)) return false;
  }
  return true;
}

interface Context {
  $implicit: Message;
  index: number;
}

export const MEASURED_HISTORY = new InjectionToken<
  (chat: ChatContext) => HistoryWindow | undefined
>('Measured history');

/** Experimental opt-in for the built-in transcript. */
export function ɵprovideMeasuredHistory(): Provider {
  return {
    provide: MEASURED_HISTORY,
    useValue(chat: ChatContext) {
      if (typeof ResizeObserver === 'undefined') return undefined;
      const list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      const history = new HistoryWindow(list, chat);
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
  message: Message;
  previous?: Message['role'];
}

class WidthCache {
  readonly rows = new Map<string, CachedRow>();
  readonly estimates = new Map<Message['role'], Sample>();

  lookup(messages: ɵMessageReader, index: number): CachedRow | undefined {
    const message = requireRow(messages, index);
    const row = this.rows.get(message.id);
    return row?.message === message &&
      row.previous === rowAt(messages, index - 1)?.role ? row : undefined;
  }

  remember(messages: ɵMessageReader, index: number, size: RowSize): void {
    const message = requireRow(messages, index);
    this.rows.set(message.id, { ...size, message, previous: rowAt(messages, index - 1)?.role });
  }
}

export class HistoryWindow {
  private messages: ɵMessageReader = [];
  private count = 0;
  private start = 0;
  private end = 0;
  // View slots are ordered but may include a focused row or editor outside
  // the viewport. No intervening rows need to be mounted to keep it alive.
  private indices: number[] = [];
  // Tool results belong to their assistant's trace. They have no row, height
  // or keyboard stop, but the template still needs the original indices.
  private ordinals: number[] = [];
  private visibleHistory = 0;
  private session?: { agent: Agent; thread: string | null; epoch: number };
  private reset = false;
  private restore?: { index: number; y: number; focus: boolean };
  private scroller: HTMLElement | null;
  private disclosures = new WeakMap<Message, Disclosure[]>();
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
  // Set while a ResizeObserver delivery runs. Mounting rows then would resize
  // the list after its own notification was gathered, which browsers report
  // as "ResizeObserver loop completed with undelivered notifications".
  private observing = false;
  private readonly resize = new ResizeObserver((entries = []) => {
    this.observing = true;
    try {
      this.resized(entries);
    } finally {
      this.observing = false;
    }
  });

  private resized(entries: readonly ResizeObserverEntry[]): void {
    // The live answer is outside the measured rows. A list-only resize can
    // be its Markdown or media settling after the message effect has run.
    if (entries.some(entry => entry.target === this.list)) this.chat().followIfPinned();
    if (!this.count) return;
    if (this.list.clientWidth !== this.width) return this.reflow();
    if (!this.edges.length) return;
    let changed = false;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const index = this.observed.get(row);
      if (index === undefined) continue;
      const id = requireRow(this.messages, index).id;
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
  }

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

  constructor(private readonly list: HTMLElement, private readonly chat: ChatContext) {
    // Corrections below explicitly preserve the reader's position.
    list.style.overflowAnchor = 'none';
    this.scroller = list.parentElement;
    list.setAttribute('role', 'list');
    this.scroller?.setAttribute('aria-keyshortcuts', 'Home End');
    this.scroller?.setAttribute('aria-description', 'Use Home or End to focus the first or last message, then Up or Down to move between messages.');
    this.resize.observe(list);
    this.edits.observe(list, { childList: true });
    this.scroller?.addEventListener('keydown', this.onKeydown);
    if (list.parentElement) this.resize.observe(list.parentElement);
    list.parentElement?.addEventListener('scroll', this.update, { passive: true });
    document.fonts?.addEventListener('loadingdone', this.fontsChanged);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.edits.disconnect();
    this.scroller?.removeEventListener('keydown', this.onKeydown);
    this.scroller?.removeEventListener('scroll', this.update);
    this.scroller?.removeAttribute('aria-keyshortcuts');
    this.scroller?.removeAttribute('aria-description');
    this.observed.clear();
    this.widths.clear();
    this.cache = new WidthCache();
    this.anchor = undefined;
    this.answer = undefined;
    this.session = undefined;
    this.messages = [];
    this.scroller = null;
    document.fonts?.removeEventListener('loadingdone', this.fontsChanged);
  }

  // Read these signals alongside the message snapshot. An ID assigned to a
  // previously anonymous thread does not by itself replace the session.
  trackSession(): void {
    const agent = this.chat().host.agent();
    const thread = agent.threadId();
    const epoch = agent.sessionEpoch();
    const old = this.session;
    if (old && (old.agent !== agent || old.epoch !== epoch ||
        (old.thread !== null && old.thread !== thread))) this.reset = true;
    if (!old || this.reset || old.thread !== thread) this.session = { agent, thread, epoch };
  }

  keepsTail(messages: ɵMessageReader): boolean {
    return !!messages.length && this.messages.at(-1)?.id === messages.at(-1)?.id;
  }

  // Keep the reader's offset into a surviving row. If it was removed,
  // continue at the first surviving successor, then the nearest predecessor.
  private remap(messages: ɵMessageReader, count: number): void {
    const positions = new Map<string, number>();
    this.ordinals = [];
    this.visibleHistory = 0;
    for (let i = 0; i < messages.length; i++) {
      const m = requireRow(messages, i);
      if (m.role === 'tool') continue;
      positions.set(m.id, i);
      if (i < count) this.ordinals[i] = ++this.visibleHistory;
    }
    const old = this.messages;
    const anchor = this.anchor;
    this.restore = undefined;
    if (!this.reset && anchor && !this.chat().pinned()) {
      const from = this.observed.get(anchor.row) ?? this.count;
      const prior = old.at(from);
      let index = prior && positions.get(prior.id);
      const y = index === undefined ? 0 : anchor.y;
      for (let i = from + 1; index === undefined && i < old.length; i++) index = positions.get(requireRow(old, i).id);
      for (let i = from - 1; index === undefined && i >= 0; i--) index = positions.get(requireRow(old, i).id);
      if (index !== undefined) {
        this.restore = { index, y, focus: anchor.row.contains(this.list.ownerDocument.activeElement) };
      }
    }

    // Keep surviving views in place, especially a focused control or editor.
    // Never reuse a row's disclosure injector for a different message.
    let boundary = count;
    for (let slot = this.indices.length - 1; slot >= 0; slot--) {
      const message = requireRow(old, this.indices[slot]);
      const index = positions.get(message.id);
      if (this.reset || index === undefined || index >= boundary || messages.at(index) !== message) {
        this.container.remove(slot);
        this.indices.splice(slot, 1);
        continue;
      }
      boundary = index;
      this.indices[slot] = index;
      const view = this.container.get(slot) as EmbeddedViewRef<Context>;
      view.context.index = index;
      view.detectChanges();
    }
  }

  render(
    messages: ɵMessageReader, container: ViewContainerRef, response: ViewContainerRef,
    template: TemplateRef<Context>, invalid: Set<string>
  ): void {
    this.container = container;
    this.template = template;
    const last = messages.at(-1);
    const answer = last?.role === 'assistant' ? last : undefined;
    const count = messages.length - Number(!!answer);
    // A first answer can be appended without changing a single history row.
    const same = !this.reset && count === this.count && (ɵonlyTailChanged(this.messages, messages) ||
      sameRows(this.messages, messages, count));
    const shown = this.answer?.context.$implicit;
    const answerChanged = shown?.id !== answer?.id && !(count === this.count && ɵcontinuesReasoning(shown, answer));
    if (this.reset) {
      if (this.list.contains(this.list.ownerDocument.activeElement)) {
        this.scroller?.focus({ preventScroll: true });
      }
      this.widths.clear();
      this.cache = new WidthCache();
      this.disclosures = new WeakMap();
      this.chat().editingMessageId.set(null);
      this.chat().editDraft.set(null);
      this.chat().pinned.set(true);
    }
    if (!same) this.remap(messages, count);
    this.messages = messages;
    this.count = count;
    if (!same) {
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
          if (cache.lookup(messages, i)) live.add(requireRow(messages, i).id);
        }
        for (const id of cache.rows.keys()) if (!live.has(id)) cache.rows.delete(id);
        cache.estimates.clear();
      }
      const end = Math.min(count, (this.restore?.index ?? count) + 8);
      this.mount(count <= 32 ? 0 : Math.max(0, end - 16), count <= 32 ? count : end);
      // A tail sample's leading assistant is not the transcript's :first-child.
      if (this.start) this.spacer(this.before, 1, this.list.firstChild);
      cancelAnimationFrame(this.frame);
      if (!this.restore) this.frame = requestAnimationFrame(() => this.reflow());
    } else if (invalid.size) {
      for (const id of invalid) {
        for (const cache of this.widths.values()) cache.rows.delete(id);
      }
      for (let i = 0; i < container.length; i++) {
        if (invalid.has(requireRow(messages, this.indices[i]).id)) container.get(i)?.detectChanges();
      }
    }
    if (this.answer && (this.reset || answerChanged)) {
      response.clear();
      this.answer = undefined;
    }
    if (answer) {
      this.answer ??= response.createEmbeddedView(template, { $implicit: answer, index: count });
      this.answer.context.$implicit = answer;
      this.answer.context.index = count;
      this.answer.detectChanges();
    }
    if (!same || answerChanged) this.watchRows();
    // Restore geometry before the browser can dispatch a scroll event for
    // the temporarily shortened list and mistakenly pin it to the bottom.
    if (!same && this.restore) this.reflow();
    this.reset = false;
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
    // Only rendered rows enter the accessibility tree. Expose their logical
    // positions, including the separately mounted live answer and inline editor.
    const total = this.visibleHistory + Number(!!this.answer);
    for (let slot = 0; slot < rows.length; slot++) {
      const row = rows[slot];
      const index = this.indices[slot] ?? this.count;
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-posinset', String(this.ordinals[index] ?? total));
      row.setAttribute('aria-setsize', String(total));
      row.tabIndex = -1;
    }
    for (let slot = 0; slot < this.indices.length; slot++) {
      const row = rows[slot];
      if (!row) continue;
      current.set(row, this.indices[slot]);
      if (!this.observed.has(row)) this.resize.observe(row, { box: 'border-box' });
    }
    for (const row of this.observed.keys()) if (!current.has(row)) this.resize.unobserve(row);
    this.observed = current;
  }

  private nodeAt(index: number): HTMLElement | undefined {
    const slot = index === this.count ? this.indices.length : this.indices.indexOf(index);
    return this.rows()[slot];
  }

  rowFor(id: string): HTMLElement | undefined {
    return this.ensureRow(findRow(this.messages, message => message.id === id));
  }

  private ensureRow(index: number): HTMLElement | undefined {
    const scroll = this.scroller;
    const message = rowAt(this.messages, index);
    if (!scroll || !message || message.role === 'tool') return undefined;
    if (this.count && (!this.edges.length || this.width !== this.list.clientWidth)) this.reflow();
    if (!this.nodeAt(index)) {
      if (!this.edges.length) return undefined;
      const [start, end] = historyRange(this.edges, this.edges[index], scroll.clientHeight);
      this.mount(start, end);
      this.pad();
      this.refineWindow(this.edges[index], scroll);
    }
    return this.nodeAt(index);
  }

  private focusRow(index: number): void {
    const row = this.ensureRow(index);
    if (!row) return;
    row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    row.focus({ preventScroll: true });
    this.update();
  }

  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'Tab') {
      // Do not steal editing, selection or nested controls' keystrokes.
      if (event.altKey || event.shiftKey || (!this.edges.length && this.count)) return;
      const target = event.target as HTMLElement;
      const slot = this.rows().indexOf(target);
      if (slot < 0 && target !== this.scroller) return;
      const index = this.indices[slot] ?? this.count;
      let next: number;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = this.messages.length - 1;
      else if (slot >= 0 && event.key === 'ArrowUp') next = index - 1;
      else if (slot >= 0 && event.key === 'ArrowDown') next = index + 1;
      else return;
      const step = event.key === 'End' || event.key === 'ArrowUp' ? -1 : 1;
      while (rowAt(this.messages, next)?.role === 'tool') next += step;
      event.preventDefault();
      this.focusRow(next);
      return;
    }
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
    for (let index = start; index < end; index++) {
      const message = requireRow(this.messages, index);
      if (message.role === 'tool') continue;
      if (this.indices[slot] !== index) {
        const context = { $implicit: message, index };
        this.container.createEmbeddedView(this.template, context, {
          index: slot, injector: this.rowInjector(context.$implicit),
        }).detectChanges();
        this.indices.splice(slot, 0, index);
      }
      slot++;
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
      const { role, content } = requireRow(this.messages, index);
      if (!size || rows[i].localName === 'chat-message-editor' || estimates.has(role)) continue;
      const body = rows[i].querySelector('.chat-message__bubble, .chat-message__assistant-body');
      const style = body && getComputedStyle(body);
      const textHeight = body && style ? body.getBoundingClientRect().height -
        (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0) : 0;
      estimates.set(role, {
        ...size, characters: content.length, textHeight,
        lineHeight: style ? parseFloat(style.lineHeight) : 0,
      });
    }
    this.sizes = new Float64Array(this.count);
    this.edges = new Array(this.count + 1);
    this.edges[0] = 0;
    for (let i = 0; i < this.count; i++) {
      const { role, content } = requireRow(this.messages, i);
      if (role === 'tool') continue;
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
    const restore = this.restore;
    this.restore = undefined;
    if (restore && scroll) {
      const row = this.nodeAt(restore.index);
      if (row) {
        scroll.scrollTop += row.getBoundingClientRect().top - scroll.getBoundingClientRect().top - restore.y;
        if (restore.focus && this.list.ownerDocument.activeElement === this.list.ownerDocument.body) {
          row.focus({ preventScroll: true });
        }
      }
    }
    const anchor = this.anchor;
    // ResizeObserver can beat the scroll event. Only correct the offset
    // while the reader is still at the position that established it.
    if (scroll && anchor?.row.parentElement === this.list && scroll.scrollTop === anchor.top) {
      const y = anchor.row.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      if (Math.abs(y - anchor.y) > 0.5) scroll.scrollTop += y - anchor.y;
      anchor.top = scroll.scrollTop;
    }
    this.chat().followIfPinned();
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
      if (row?.localName !== 'chat-message-editor' && row?.dataset['messageId'] !== requireRow(this.messages, position).id) continue;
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
      // The window already covers a viewport on either side. Extend it on
      // the next frame, outside the delivery, rather than resize the list now.
      if (this.observing) {
        this.frame = requestAnimationFrame(this.update);
        break;
      }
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
