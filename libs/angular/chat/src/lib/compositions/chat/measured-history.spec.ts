import { afterEach, describe, expect, it, vi } from 'vitest';
import { DestroyRef, getDebugNode } from '@angular/core';
import { createAgent } from '@threadplane/angular';
import { ɵregisterMessageReader } from '@threadplane/core';
import { TestBed } from '@angular/core/testing';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { mockAgent } from '../../testing/mock-agent';
import { staticDelivery, streamingDelivery, type Message } from '../../agent';
import { ChatComponent } from './chat.component';
import { historyRange, ɵprovideMeasuredHistory } from './measured-history';

describe('measured history window', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders 200 deltas over 10,000 rows without materializing the public array', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* static sizes */ }
      unobserve() { /* static sizes */ }
      disconnect() { /* static sizes */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const history: Message[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: String(i), role: 'user', content: 'Question', delivery: staticDelivery(String(i)),
    }));
    let snapshot = { messages: history };
    let notify = () => { /* no subscriber yet */ };
    const session = {
      getSnapshot: () => snapshot,
      subscribe(callback: () => void) {
        notify = callback;
        return () => { /* fixture owns the session */ };
      },
      dispose: async () => undefined,
    };
    const source = TestBed.runInInjectionContext(() => createAgent({ createSession: async () => session }));
    await Promise.resolve();
    const agent = Object.assign(mockAgent(), { messages: source.messages });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    let reads = 0;
    let historyReads = 0;
    const key = { base: history };
    for (let step = 0; step <= 200; step++) {
      historyReads = 0;
      const content = 'x'.repeat(Math.min(200, step + 1));
      const delivery = step === 200 ? staticDelivery('a') : streamingDelivery('a');
      const answer: Message = { id: 'a', role: 'assistant', content, delivery };
      snapshot = { get messages() { reads++; return [...history, answer]; } };
      ɵregisterMessageReader(snapshot, {
        length: history.length + 1,
        at(index) {
          const i = index < 0 ? this.length + index : index;
          if (i === history.length) return answer;
          if (i >= 0 && i < history.length) historyReads++;
          return i < 0 ? undefined : history[i];
        },
      }, key);
      notify();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-message-id="a"]').textContent).toContain(content);
      expect(reads).toBe(0);
      // Allow the mounted window and its neighbors, independent of transcript size.
      expect(historyReads).toBeLessThan(128);
    }
    expect(Array.isArray(source.messages())).toBe(true);
    expect(source.messages().at(-1)?.content).toBe('x'.repeat(200));
    expect(reads).toBe(1);
    snapshot = { messages: history };
    notify();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-message-id="a"]')).toBeNull();
    fixture.destroy();
  });

  it('starts long histories at the tail without first mounting the whole transcript', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* no simulated size changes */ }
      disconnect() { /* no subscriptions */ }
      unobserve() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const history: Message[] = Array.from({ length: 500 }, (_, i) => ({
      id: String(i), role: i % 2 ? 'user' : 'assistant', content: 'row ' + i,
      delivery: staticDelivery(String(i)),
    }));
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', rawMessagesAgent({ messages: history }));
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('chat-message-list > chat-message');
    expect(rows.length).toBeLessThanOrEqual(32);
    expect(rows[rows.length - 1].dataset.messageId).toBe('499');
    // Only the first row of the entire conversation loses its top margin.
    expect(rows[0].matches(':first-child')).toBe(false);
    fixture.destroy();
  });

  it('focuses the edited message even when earlier user rows are unmounted', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* keep the initial tail window */ }
      unobserve() { /* no subscriptions */ }
      disconnect() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const messages = Array.from({ length: 64 }, (_, i) => ({
      id: String(i), role: 'user' as const, content: 'Question ' + i,
    }));
    const fixture = TestBed.createComponent(ChatComponent);
    const root: HTMLElement = fixture.nativeElement;
    const agent = mockAgent({ messages, commands: ['edit'] });
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    expect(root.querySelector('[data-message-id="0"]')).toBeNull();
    fixture.componentInstance.onEditOpen('63');
    fixture.detectChanges();
    expect(document.activeElement).toBe(root.querySelector('chat-message-editor textarea'));
    fixture.componentInstance.onEditSend('63', 'Revised question');
    fixture.detectChanges();
    await fixture.whenStable();
    const edited = root.querySelector('[data-message-id="' + agent.messages().at(-1)?.id + '"]');
    expect(edited?.textContent).toContain('Revised question');
    expect(document.activeElement).toBe(edited);
  });

  it('measures only visited rows and reuses matching heights when a width returns', async ({ onTestFinished }) => {
    const fonts = new EventTarget();
    const original = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    onTestFinished(() => {
      if (original) Object.defineProperty(document, 'fonts', original);
      else Reflect.deleteProperty(document, 'fonts');
    });
    let resize!: () => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly callback: () => void) {}
      observe(target: HTMLElement) {
        if (target.localName === 'chat-message-list') resize = this.callback;
      }
      unobserve() { /* no subscriptions */ }
      disconnect() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const history: Message[] = Array.from({ length: 64 }, (_, i) => ({
      id: String(i), role: 'user', content: 'row ' + i, delivery: staticDelivery(String(i)),
    }));
    const fixture = TestBed.createComponent(ChatComponent);
    const agent = rawMessagesAgent({ messages: history });
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    const list: HTMLElement = fixture.nativeElement.querySelector('chat-message-list');
    const scroll = list.parentElement!;
    list.style.paddingTop = '0px';
    let width = 500;
    Object.defineProperty(list, 'clientWidth', { get: () => width });
    Object.defineProperty(scroll, 'clientHeight', { value: 100 });
    const measured: string[] = [];
    const styleFor = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node) => {
      if (node.localName === 'chat-message') measured.push(node.getAttribute('data-message-id')!);
      return styleFor(node);
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.localName !== 'chat-message') return new DOMRect(0, 0, 500, 100);
      this.style.marginTop = '0px';
      const height = width === 300 ? 200 : Number(this.dataset['messageId']) < 32 ? 150.5 : 100;
      return new DOMRect(0, -scroll.scrollTop, 500, height);
    });
    await new Promise(requestAnimationFrame);
    const extent = () => Array.from(list.children).reduce((sum, node) => {
      const style = (node as HTMLElement).style;
      return sum + (node.localName === 'chat-message' ? node.getBoundingClientRect().height :
        (parseFloat(style.flexBasis) || 0) + (parseFloat(style.marginBottom) || 0));
    }, 0);
    // The mocked scroller starts at the top. Two real rows are visible
    // while the other 62 are still estimated from the tail.
    expect(extent()).toBe(2 * 150.5 + 62 * 100);
    expect(list.hasAttribute('data-measuring')).toBe(false);
    expect(measured).not.toContain('30');
    expect(measured).toContain('0');
    width = 300;
    resize();
    expect(extent()).toBe(64 * 200);
    const reads = measured.length;
    width = 500;
    resize();
    expect(extent()).toBe(2 * 150.5 + 62 * 100);
    expect(measured.length).toBe(reads);
    expect(scroll.querySelectorAll('chat-message-list')).toHaveLength(1);
    // Reusing a message ID must not keep the old content's measurement.
    agent.messages.set([{ ...history[0], content: 'edited' }, ...history.slice(1)]);
    fixture.detectChanges();
    await new Promise(requestAnimationFrame);
    expect(measured.slice(reads)).toEqual(['0']);
    // Rich content can change even if the ID and plain text stay the same.
    measured.length = 0;
    agent.messages.set([{ ...agent.messages()[0], blocks: [{ type: 'text', text: 'different block' }] }, ...history.slice(1)]);
    fixture.detectChanges();
    await new Promise(requestAnimationFrame);
    expect(measured).toEqual(['0']);
    // Width 300 was least recently used. Loading two more evicts it.
    for (width of [400, 450, 300]) {
      measured.length = 0;
      resize();
      expect(measured).toContain('0');
    }
    // JSDOM has no layout. Give it the measured scroll range, let the
    // initial follow writes settle, and enter history-reading mode.
    await new Promise(requestAnimationFrame);
    Object.defineProperty(scroll, 'scrollHeight', { value: extent() });
    scroll.dispatchEvent(new Event('scroll'));
    // A resize may arrive after the browser scrolls but before its scroll
    // event. The old anchor must not undo that newer navigation.
    scroll.scrollTop = 60;
    width = 420;
    resize();
    expect(scroll.scrollTop).toBe(60);
    measured.length = 0;
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(measured).toContain('0');
  });

  it('remounts history by index without recreating the live answer', async () => {
    let resize!: (entries: Partial<ResizeObserverEntry>[]) => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly callback: typeof resize) {}
      observe(target: HTMLElement) {
        if (target.localName === 'chat-message-list') resize = this.callback;
      }
      unobserve() { /* no subscriptions */ }
      disconnect() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const history: Message[] = Array.from({ length: 20 }, (_, i) => ({
      id: String(i), role: i % 2 ? 'user' : 'assistant', content: 'row ' + i,
      delivery: staticDelivery(String(i)),
    }));
    const answer: Message = { id: 'tail', role: 'assistant', content: 'a', delivery: streamingDelivery('tail') };
    const agent = rawMessagesAgent({ messages: [...history, answer], status: 'running' });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    const list: HTMLElement = fixture.nativeElement.querySelector('chat-message-list');
    const scroll = list.parentElement!;
    const rows = () => Array.from(list.querySelectorAll<HTMLElement>('chat-message'));
    const last = rows().at(-1);
    list.style.paddingTop = '0px';
    Object.defineProperty(list, 'clientWidth', { value: 500 });
    Object.defineProperty(scroll, 'clientHeight', { value: 100 });
    let top = 0;
    vi.spyOn(list, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, -top, 500, 2100));
    rows().forEach((row, i) => {
      // The synthetic rects are contiguous, including the first row.
      row.style.marginTop = '0px';
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, i * 100, 500, 100));
    });
    await new Promise(requestAnimationFrame);
    expect(rows().map(row => row.dataset['messageId'])).toEqual(['0', '1', 'tail']);
    top = 1000;
    scroll.dispatchEvent(new Event('scroll'));
    expect(rows().map(row => row.dataset['messageId'])).toEqual(['9', '10', '11', 'tail']);
    expect(Array.from(list.querySelectorAll<HTMLElement>(':scope > div'), el => el.style.flexBasis))
      .toEqual(['900px', '800px']);
    const visible = rows()[1];
    const destroyed = vi.fn();
    getDebugNode(visible)?.injector.get(DestroyRef).onDestroy(destroyed);
    agent.messages.set([...history, { ...answer, content: 'ab' }]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(rows()[1]).toBe(visible);
    expect(rows().at(-1)).toBe(last);
    expect(last?.textContent).toContain('ab');

    // A focused row can outlive its window, with one gap on either side.
    visible.tabIndex = -1;
    visible.focus();
    top = 0;
    scroll.dispatchEvent(new Event('scroll'));
    expect(document.activeElement).toBe(visible);
    expect(destroyed).not.toHaveBeenCalled();
    expect(rows().map(row => row.dataset['messageId'])).toEqual(['0', '1', '10', 'tail']);
    expect(Array.from(list.querySelectorAll<HTMLElement>(':scope > div'), el => el.style.flexBasis))
      .toEqual(['800px', '900px']);
    // A late change must survive eviction and remount at this width.
    visible.style.marginTop = '0px';
    vi.spyOn(visible, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 1000, 500, 250));
    resize([{ target: visible }]);
    visible.blur();
    top = 300;
    scroll.dispatchEvent(new Event('scroll'));
    expect(visible.isConnected).toBe(false);
    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(Array.from(list.querySelectorAll<HTMLElement>(':scope > div'), el => el.style.flexBasis))
      .toEqual(['200px', '1650px']);
  });

  it('keeps the live row when an answer takes over from its reasoning under another ID', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* no simulated size changes */ }
      unobserve() { /* no subscriptions */ }
      disconnect() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const question: Message = { id: 'u', role: 'user', content: 'Ask', delivery: staticDelivery('u') };
    const thinking: Message = {
      id: 'r', role: 'assistant', content: '', reasoning: 'Plan', delivery: streamingDelivery('g'),
    };
    const agent = rawMessagesAgent({ messages: [question, thinking], status: 'running' });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    const panel = () => (fixture.nativeElement as HTMLElement).querySelector('chat-reasoning');
    const before = panel();
    expect(before).not.toBeNull();
    agent.messages.set([question, { ...thinking, id: 'a', content: 'Answer' }]);
    fixture.detectChanges();
    expect(panel()).toBe(before);
    expect(before?.closest('chat-message')?.getAttribute('data-message-id')).toBe('a');
    fixture.destroy();
  });

  // Each boundary includes all preceding margins and fractional row heights.
  const offsets = [0, 50.25, 250, 310.75, 430, 995, 1200.5, 2250, 2400];
  it('keeps a viewport of overscan and both partial rows', () => {
    expect(historyRange(offsets, 350, 50)).toEqual([2, 5]);
    expect(historyRange(offsets, 500, 50)).toEqual([4, 5]);
  });
  it('does not include a row ending exactly at the start', () => {
    expect(historyRange(offsets, 300, 50)).toEqual([2, 4]);
  });
  it('clamps at the list edges and inside a long live answer', () => {
    expect(historyRange(offsets, -16, 100)).toEqual([0, 2]);
    expect(historyRange(offsets, 2350, 100)).toEqual([7, 8]);
    expect(historyRange(offsets, 7000, 100)).toEqual([8, 8]);
    expect(historyRange([0], 0, 100)).toEqual([0, 0]);
  });
});
