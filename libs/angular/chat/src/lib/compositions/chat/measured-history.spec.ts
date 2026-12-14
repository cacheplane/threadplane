import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { staticDelivery, streamingDelivery, type Message } from '../../agent';
import { ChatComponent } from './chat.component';
import { historyRange, ɵprovideMeasuredHistory } from './measured-history';

describe('measured history window', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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

  it('refines the estimated prefix with each actual row and disposes the measuring views', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* measurement is driven by the initial frame */ }
      unobserve() { /* no subscriptions */ }
      disconnect() { /* no subscriptions */ }
    });
    TestBed.configureTestingModule({ providers: [ɵprovideMeasuredHistory()] });
    const history: Message[] = Array.from({ length: 64 }, (_, i) => ({
      id: String(i), role: 'user', content: 'row ' + i, delivery: staticDelivery(String(i)),
    }));
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', rawMessagesAgent({ messages: history }));
    fixture.detectChanges();
    const list: HTMLElement = fixture.nativeElement.querySelector('chat-message-list');
    const scroll = list.parentElement!;
    list.style.paddingTop = '0px';
    Object.defineProperty(list, 'clientWidth', { value: 500 });
    Object.defineProperty(scroll, 'clientHeight', { value: 100 });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.localName !== 'chat-message') return new DOMRect(0, 0, 500, 100);
      this.style.marginTop = '0px';
      const height = Number(this.dataset['messageId']) < 32 ? 150.5 : 100;
      return new DOMRect(0, 0, 500, height);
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
    await vi.waitFor(() => expect(list.hasAttribute('data-measuring')).toBe(false));
    expect(extent()).toBe(32 * 150.5 + 32 * 100);
    expect(scroll.querySelectorAll('chat-message-list')).toHaveLength(1);
  });

  it('remounts history by index without recreating the live answer', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() { /* geometry is supplied below */ }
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
    agent.messages.set([...history, { ...answer, content: 'ab' }]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(rows()[1]).toBe(visible);
    expect(rows().at(-1)).toBe(last);
    expect(last?.textContent).toContain('ab');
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
