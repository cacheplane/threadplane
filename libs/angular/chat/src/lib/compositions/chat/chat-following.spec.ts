import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChatComponent } from './chat.component';
import { mockAgent } from '../../testing/mock-agent';
import { staticDelivery, streamingDelivery, type Message } from '../../agent';

let resized: { callback: () => void; observed: Element[] }[] = [];
let frames: FrameRequestCallback[] = [];
let host: HTMLElement | undefined;
beforeEach(() => {
  resized = [];
  frames = [];
  vi.stubGlobal('ResizeObserver', class {
    private readonly observed: Element[] = [];
    constructor(callback: () => void) { resized.push({ callback, observed: this.observed }); }
    observe = (el: Element) => { this.observed.push(el); };
    disconnect = vi.fn();
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  host?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const msg = (id: string, role: Message['role'], content = id): Message =>
  ({ id, role, content, delivery: staticDelivery(id) });
const reply = (content: string): Message =>
  ({ id: 'a2', role: 'assistant', content, delivery: streamingDelivery('run') });
const history = [msg('u1', 'user'), msg('a1', 'assistant')];
const flush = () => { while (frames.length) frames.splice(0).forEach((frame) => frame(0)); };
/** jsdom reports :focus-visible false for programmatic focus; as from the keyboard. */
const fromKeyboard = () => {
  const { matches } = Element.prototype;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':focus-visible' ? this === document.activeElement : matches.call(this, selector);
  });
};
const fire = (target: EventTarget, type: string, init: object = {}) =>
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));

/** A 200 px transcript over 1,000 px of content, pinned to its end at 800, with controls in the last reply. */
function open(status: 'idle' | 'running' = 'running') {
  TestBed.configureTestingModule({});
  const fx = TestBed.createComponent(ChatComponent);
  const agent = mockAgent({ status, messages: [...history, msg('u2', 'user'), reply('One')] });
  fx.componentRef.setInput('agent', agent);
  host = fx.nativeElement as HTMLElement;
  document.body.append(host);
  fx.detectChanges();
  const el = host.querySelector<HTMLElement>('.chat-scroll');
  const last = host.querySelector<HTMLElement>('chat-message[data-message-id="a2"]');
  if (!el || !last) throw new Error('the transcript did not render');
  let height = 1000;
  let visible = 200;
  let top = 800;
  const report = (changed: (target: Element) => boolean) => {
    for (const { callback, observed } of resized) if (observed.some(changed)) callback();
    flush();
    fx.detectChanges();
  };
  Object.defineProperties(el, {
    scrollHeight: { configurable: true, get: () => height },
    clientHeight: { configurable: true, get: () => visible },
    scrollTop: { configurable: true, get: () => top, set: (value: number) => { top = Math.min(value, height - visible); } },
  });
  const text = document.createElement('p');
  text.textContent = 'Some words';
  const slider = Object.assign(document.createElement('input'), { type: 'range' });
  const button = document.createElement('button');
  last.append(text, slider, button);
  fx.componentInstance.scrollToBottom();
  flush();
  // An observer reports the first size of what it observes.
  report(() => true);
  return {
    fx, agent, text, slider, button,
    top: () => top,
    /** The person scrolls with the wheel or the scrollbar; the browser reports it afterwards. */
    scrollTo(value: number) {
      if (value > top) fire(el, 'wheel', { deltaY: value - top });
      this.browserScrollsTo(value);
    },
    /** The browser scrolls, as it does for focus or for content that moved. */
    browserScrollsTo(value: number) { el.scrollTop = value; fire(el, 'scroll'); fx.detectChanges(); },
    reportScroll() { fire(el, 'scroll'); fx.detectChanges(); },
    /** Content changes, and the browser moves the reader, with nothing reported yet. */
    shift(by: number, to: number) { height += by; top = to; },
    grow(by: number) { height += by; report((target) => target !== el); },
    /** Only the visible area changes: the composer grows, or the window. The browser keeps the reader inside. */
    resize(to: number) { visible = to; top = Math.min(top, height - to); report((target) => target === el); },
    set(messages: Message[]) { agent.messages.set(messages); fx.detectChanges(); flush(); },
    bubble: () => host?.querySelector<HTMLElement>('chat-scroll-bubble button') ?? null,
    composer: () => host?.querySelector('chat-input textarea') as HTMLTextAreaElement,
  };
}

describe('ChatComponent leaves a control in use where it is', () => {
  it('does not take content that got shorter and then longer for a scroll up', () => {
    const chat = open();
    // A placeholder left and a taller block came, before the browser reported either.
    chat.shift(300, 780);
    chat.reportScroll();
    expect(chat.bubble()).toBeNull();
    expect(chat.top()).toBe(1100);
    flush();
    chat.scrollTo(900);
    expect(chat.bubble()).not.toBeNull();
  });

  it('lets a reader who came back to the end leave it again', () => {
    const chat = open();
    chat.scrollTo(100);
    chat.grow(1000);
    chat.scrollTo(1800);
    expect(chat.bubble()).toBeNull();
    chat.scrollTo(1500);
    expect(chat.top()).toBe(1500);
    expect(chat.bubble()).not.toBeNull();
  });

  it.each(['pressing', 'pressing and releasing', 'focusing'])('stops following a streaming reply after %s a slider', (how) => {
    const chat = open();
    if (how === 'focusing') chat.slider.focus();
    else fire(chat.slider, 'pointerdown');
    if (how === 'pressing and releasing') fire(document, 'pointerup');
    chat.grow(300);
    chat.set([...history, msg('u2', 'user'), reply('One two')]);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).not.toBeNull();
  });

  it('keeps following until there is something below to follow', () => {
    const chat = open();
    fire(chat.button, 'pointerdown');
    chat.grow(32);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
    chat.grow(1);
    expect(chat.bubble()).not.toBeNull();
  });

  it('holds plain text only while it is pressed or selected', () => {
    const chat = open();
    fire(chat.text, 'pointerdown');
    chat.grow(20);
    expect(chat.top()).toBe(800);
    fire(chat.text, 'pointerup');
    chat.grow(20);
    expect(chat.top()).toBe(840);
    fire(chat.text, 'pointerdown');
    document.getSelection()?.selectAllChildren(chat.text);
    fire(chat.text, 'pointerup');
    chat.grow(100);
    expect(chat.top()).toBe(840);
    expect(chat.bubble()).not.toBeNull();
  });

  it('keeps the use of a pressed button that does not take focus, as in Safari', () => {
    const chat = open();
    fire(chat.button, 'pointerdown');
    chat.button.closest<HTMLElement>('.chat-scroll')?.focus();
    fire(chat.button, 'pointerup');
    chat.grow(300);
    expect(chat.top()).toBe(800);
  });

  it('does not take a touch scroll that starts on a control for its use', () => {
    const chat = open();
    fire(chat.slider, 'pointerdown');
    fire(chat.slider, 'pointercancel');
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });

  it('keeps text a long press selected', () => {
    const chat = open();
    fire(chat.text, 'pointerdown');
    fire(chat.text, 'pointercancel');
    document.getSelection()?.selectAllChildren(chat.text);
    chat.grow(300);
    expect(chat.top()).toBe(800);
  });

  it('follows again after the button, a scroll to the end or a new message', () => {
    const chat = open();
    chat.slider.focus();
    chat.grow(300);
    chat.bubble()?.click();
    expect(chat.top()).toBe(1100);
    flush();
    chat.grow(100);
    expect(chat.top()).toBe(1200);

    fire(chat.slider, 'pointerdown');
    fire(chat.slider, 'pointerup');
    chat.grow(100);
    expect(chat.top()).toBe(1200);
    chat.scrollTo(1300);
    expect(chat.bubble()).toBeNull();
    chat.grow(100);
    expect(chat.top()).toBe(1400);

    fire(chat.slider, 'pointerdown');
    fire(chat.slider, 'pointerup');
    chat.grow(100);
    expect(chat.top()).toBe(1400);
    chat.set([...history, msg('u2', 'user'), reply('One'), msg('u3', 'user')]);
    chat.grow(100);
    expect(chat.top()).toBe(1600);
    expect(chat.bubble()).toBeNull();
  });

  it('holds a focused control that the browser scrolls to the end', () => {
    const chat = open();
    chat.scrollTo(100);
    chat.grow(100);
    fire(chat.text, 'keydown', { key: 'Tab' });
    chat.slider.focus();
    chat.browserScrollsTo(900);
    expect(chat.bubble()).toBeNull();
    chat.grow(300);
    expect(chat.top()).toBe(900);
    expect(chat.bubble()).not.toBeNull();
  });

  it.each(['pressed', 'focused'])('holds a %s control when content above it grows', (how) => {
    const chat = open();
    if (how === 'focused') {
      chat.slider.focus();
      // It moves the slider, not the transcript.
      fire(chat.slider, 'keydown', { key: 'End' });
    } else {
      fire(chat.slider, 'pointerdown');
      // The end of a flick that began before the press.
      fire(chat.text, 'wheel', { deltaY: 4 });
    }
    chat.shift(120, 920);
    chat.reportScroll();
    chat.grow(300);
    expect(chat.top()).toBe(920);
    expect(chat.bubble()).not.toBeNull();
  });

  it('follows again once the control is gone', () => {
    const chat = open();
    fire(chat.button, 'pointerdown');
    fire(chat.button, 'pointerup');
    chat.button.remove();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    expect(chat.bubble()).toBeNull();
  });

  it('follows again after a scroll key or a touch scroll to the end', () => {
    const chat = open();
    chat.button.focus();
    chat.grow(300);
    fire(chat.button, 'keydown', { key: 'End' });
    chat.browserScrollsTo(1100);
    chat.grow(300);
    expect(chat.top()).toBe(1400);

    document.getSelection()?.selectAllChildren(chat.text);
    fire(chat.text, 'pointerdown');
    fire(chat.text, 'pointerup');
    chat.grow(300);
    expect(chat.top()).toBe(1400);
    fire(chat.text, 'pointerdown');
    fire(chat.text, 'pointercancel');
    chat.browserScrollsTo(1700);
    chat.grow(300);
    expect(chat.top()).toBe(2000);
  });

  it('does not resume when shorter content moves the end to the reader', () => {
    const chat = open();
    chat.slider.focus();
    chat.grow(100);
    chat.grow(-150);
    chat.browserScrollsTo(750);
    chat.grow(300);
    expect(chat.top()).toBe(750);
    expect(chat.bubble()).not.toBeNull();
  });

  it('never stops for the composer, and going to it ends the use of a control', () => {
    const chat = open();
    chat.slider.focus();
    chat.composer().focus();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    fire(chat.composer(), 'pointerdown');
    chat.grow(300);
    expect(chat.top()).toBe(1400);
  });

  it.each(['a button in a message', 'Regenerate'])('follows the run that %s starts', (which) => {
    const chat = open('idle');
    fire(chat.button, 'pointerdown');
    chat.button.focus();
    fire(chat.button, 'pointerup');
    if (which === 'Regenerate') {
      (chat.agent as { regenerate?: unknown }).regenerate = vi.fn(async () => 'success');
      chat.fx.componentInstance.onRegenerate(3);
    } else chat.agent.status.set('running');
    chat.fx.detectChanges();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    expect(chat.bubble()).toBeNull();
  });

  it.each(['pressed', 'focused'])('holds a %s slider when a run starts by itself', (how) => {
    const chat = open('idle');
    if (how === 'pressed') fire(chat.slider, 'pointerdown');
    else chat.slider.focus();
    chat.agent.status.set('running');
    chat.fx.detectChanges();
    chat.grow(300);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).not.toBeNull();
  });

  it('holds a button still pressed, and selected text, when a run starts by itself', () => {
    const chat = open('idle');
    fire(chat.button, 'pointerdown');
    chat.agent.status.set('running');
    chat.fx.detectChanges();
    chat.grow(300);
    expect(chat.top()).toBe(800);
    fire(chat.button, 'pointerup');

    chat.agent.status.set('idle');
    chat.fx.detectChanges();
    flush();
    chat.fx.componentInstance.scrollToBottom();
    flush();
    fire(chat.text, 'pointerdown');
    document.getSelection()?.selectAllChildren(chat.text);
    fire(chat.text, 'pointerup');
    chat.agent.status.set('running');
    chat.fx.detectChanges();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });

  it('follows again, with no button to do so, once nothing is left below a held control', () => {
    const chat = open();
    chat.scrollTo(0);
    chat.slider.focus();
    expect(chat.bubble()).not.toBeNull();
    // The whole transcript fits, so the browser has no scroll to report.
    chat.grow(-850);
    expect(chat.bubble()).toBeNull();
    chat.composer().focus();
    chat.grow(850);
    expect(chat.top()).toBe(800);
  });

  it('hides the button again when what is left below a held control would not be missed', () => {
    const chat = open();
    chat.slider.focus();
    chat.grow(100);
    expect(chat.bubble()).not.toBeNull();
    chat.grow(-68);
    expect(chat.bubble()).toBeNull();
    expect(chat.top()).toBe(800);
    chat.grow(1);
    expect(chat.bubble()).not.toBeNull();
  });

  it('watches the visible area too, which can grow until nothing is left below', () => {
    const chat = open('idle');
    chat.scrollTo(500);
    expect(chat.bubble()).not.toBeNull();
    chat.resize(500);
    expect(chat.top()).toBe(500);
    expect(chat.bubble()).toBeNull();
  });

  it('leaves a reader just above the end alone when only the visible area changes', () => {
    const chat = open('idle');
    chat.scrollTo(700);
    expect(chat.bubble()).toBeNull();
    // The composer takes another line, and gives it back.
    chat.resize(176);
    chat.resize(152);
    chat.resize(200);
    expect(chat.top()).toBe(700);
    // One at the end stays there.
    chat.scrollTo(800);
    chat.resize(176);
    expect(chat.top()).toBe(824);
    chat.resize(152);
    expect(chat.top()).toBe(848);
  });

  it.each(['pressed', 'focused'])('leaves a %s control in the page when messages follow it', (how) => {
    const chat = open();
    const row = chat.slider.closest('chat-message');
    const list = host?.querySelector('chat-message-list') as HTMLElement;
    const watch = new MutationObserver(() => undefined);
    watch.observe(list, { childList: true });
    const removed = () => watch.takeRecords().flatMap((record) => Array.from(record.removedNodes));
    const order = () => Array.from(list.querySelectorAll<HTMLElement>('chat-message'), (el) => el.dataset['messageId']);
    if (how === 'pressed') fire(chat.slider, 'pointerdown');
    else chat.slider.focus();
    const before = [...history, msg('u2', 'user'), reply('One')];
    const tool = msg('t', 'tool');
    chat.set([...before, tool]);
    const last = { ...reply('Two'), id: 'a3' };
    chat.set([...before, tool, last]);
    chat.set([...before, tool, { ...last, content: 'Two three' }]);
    chat.set([msg('u0', 'user'), ...before, tool, { ...last, content: 'Two three' }]);
    expect(removed()).not.toContain(row);
    expect(order()).toEqual(['u0', 'u1', 'a1', 'u2', 'a2', 'a3']);
    expect(list.textContent).toContain('Two three');
    if (how === 'focused') expect(document.activeElement).toBe(chat.slider);
    else fire(document, 'pointerup');

    // Its use over, it joins the history with the next message.
    chat.composer().focus();
    fire(chat.composer(), 'pointerdown');
    chat.set([...before, tool, { ...last, content: 'Two three' }, msg('u3', 'user')]);
    expect(removed()).toContain(row);
    expect(order()).toEqual(['u1', 'a1', 'u2', 'a2', 'a3', 'u3']);
    expect(chat.slider.isConnected).toBe(true);
  });

  it.each([['AG-UI', 'r2'], ['LangGraph', 'a2']])('keeps the panel the reader opened, and its focus, when the answer starts over %s', (_, id) => {
    const chat = open();
    const thinking: Message = {
      id, role: 'assistant', content: '', reasoning: 'Plan', delivery: streamingDelivery('g2'),
    };
    const before = [...history, msg('u2', 'user')];
    chat.set(before);
    chat.set([...before, thinking]);
    const panel = () => host?.querySelector<HTMLElement>('chat-reasoning button');
    const toggle = panel();
    if (!toggle) throw new Error('no reasoning panel');
    toggle.focus();
    toggle.click();
    toggle.click();
    const answer: Message = { ...thinking, id: 'a2', content: 'The answer' };
    chat.set([...before, answer]);
    expect(panel()).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const row = toggle.closest<HTMLElement>('chat-message');
    expect(row?.dataset['messageId']).toBe('a2');
    expect(row?.textContent).toContain('The answer');
    // Another reply in its place is another row.
    chat.set([...before, { ...thinking, id: 'r3', delivery: streamingDelivery('g3') }]);
    chat.set([...before, { ...answer, id: 'a4', delivery: streamingDelivery('g4') }]);
    expect(panel()).not.toBe(toggle);
  });

  it('follows a message the app sends, also when the reply arrives with it', () => {
    const chat = open('idle');
    chat.scrollTo(100);
    const sent = [...history, msg('u2', 'user'), reply('One'), msg('u3', 'user')];
    chat.agent.status.set('running');
    chat.set([...sent, { ...reply('Two'), id: 'a3' }]);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
  });

  it('leaves a reader alone when older history or a new id for the prompt arrives', () => {
    const chat = open();
    chat.scrollTo(100);
    const older = [msg('u0', 'user'), ...history, msg('u2', 'user'), reply('One')];
    chat.set(older);
    const renamed = older.map((message) => (message.id === 'u2' ? msg('server-u2', 'user') : message));
    chat.set(renamed);
    chat.set([msg('u-1', 'user'), ...renamed]);
    expect(chat.top()).toBe(100);
    expect(chat.bubble()).not.toBeNull();
  });

  it.each(['the keyboard', 'a pointer'])('hands on the focus of a Regenerate pressed from %s', async (how) => {
    const chat = open('idle');
    (chat.agent as { regenerate?: unknown }).regenerate = vi.fn(async () => 'success');
    if (how === 'the keyboard') fromKeyboard();
    chat.set([...history]);
    chat.fx.componentRef.setInput('agent', chat.agent);
    chat.fx.detectChanges();
    const regenerate = host?.querySelector<HTMLElement>('[aria-label="Regenerate response"]');
    if (!regenerate) throw new Error('Regenerate is not offered');
    regenerate.focus();
    regenerate.click();
    chat.agent.status.set('running');
    chat.set([history[0]]);
    expect(document.activeElement).toBe(how === 'the keyboard' ? chat.composer() : document.body);
  });

  it.each([
    ['left', 'the composer'],
    ['stayed', 'it'],
  ])('at the end of a run, with a focused control that %s, focus is on %s', (what) => {
    fromKeyboard();
    const chat = open();
    chat.slider.focus();
    if (what === 'left') chat.slider.remove();
    chat.agent.status.set('error');
    chat.fx.detectChanges();
    flush();
    expect(document.activeElement).toBe(what === 'left' ? chat.composer() : chat.slider);
  });

  it('leaves focus alone at the end of a run when the person went elsewhere, or used a pointer', () => {
    const chat = open();
    fire(chat.slider, 'pointerdown');
    chat.slider.focus();
    fire(chat.slider, 'pointerup');
    chat.slider.remove();
    chat.agent.status.set('error');
    chat.fx.detectChanges();
    flush();
    expect(document.activeElement).toBe(document.body);
  });

  it('does not stop for focus put back on a message', () => {
    const chat = open();
    const row = chat.text.closest('chat-message') as HTMLElement;
    row.tabIndex = -1;
    row.focus();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });
});
