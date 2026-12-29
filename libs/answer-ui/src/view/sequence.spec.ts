// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { describeSequence, drawSequence, type SequenceItem } from './sequence.js';
import { sequenceStyles } from './sequence-styles.js';

let el: HTMLElement;
beforeEach(() => {
  el = document.body.appendChild(document.createElement('div'));
});
afterEach(() => el.remove());

const handshake: SequenceItem = {
  label: 'TLS 1.3 handshake',
  actors: ['Client', 'Server'],
  messages: [
    [0, 1, 'ClientHello + key share', ''],
    [1, 0, 'ServerHello + key share', 'reply'],
    [0, 1, 'Both sides derive the handshake keys', 'note'],
    [0, 0, 'Verify the certificate chain', ''],
    [0, 1, 'Finished', ''],
  ],
};
const stepped = (mark: number): SequenceItem => ({ ...handshake, mark, scrub: true });
const rows = () => Array.from(el.querySelectorAll<HTMLElement>('.sequence-rows > li'));
const box = () => el.querySelector('.sequence-box') as HTMLElement;
const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('.sequence-steps button'));
const status = () => el.querySelector('[role=status]') as HTMLElement;
const key = (name: string) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  box().dispatchEvent(event);
  return event;
};

test('draws the actors as a list and the messages as an ordered list', () => {
  drawSequence(el, handshake);
  expect(el.classList.contains('sequence')).toBe(true);
  expect(el.querySelector('.sequence-name')?.textContent).toBe('TLS 1.3 handshake');
  const actors = el.querySelector('.sequence-actors') as HTMLElement;
  expect(actors.tagName).toBe('UL');
  expect(actors.getAttribute('aria-label')).toBe('Actors');
  expect(Array.from(actors.children, (li) => li.textContent)).toEqual(['Client', 'Server']);
  expect(box().getAttribute('role')).toBe('group');
  expect(box().getAttribute('aria-label')).toBe('TLS 1.3 handshake');
  expect(el.querySelector('.sequence-rows')?.tagName).toBe('OL');
  expect(rows()).toHaveLength(5);
  // One line of life for each actor, for the eye only.
  const lives = el.querySelector('.sequence-lives') as HTMLElement;
  expect(lives.getAttribute('aria-hidden')).toBe('true');
  expect(Array.from(lives.children, (line) => (line as HTMLElement).style.getPropertyValue('--at'))).toEqual(['0', '1']);
  expect(el.style.getPropertyValue('--lanes')).toBe('2');
  expect(el.getAttribute('data-lanes')).toBe('2');
});

test('each row reads as who speaks to whom and what is said', () => {
  drawSequence(el, handshake);
  expect(rows().map((li) => li.textContent)).toEqual([
    'Client to Server: ClientHello + key share',
    'Server replies to Client: ServerHello + key share',
    'Note over Client and Server: Both sides derive the handshake keys',
    'Client to itself: Verify the certificate chain',
    'Client to Server: Finished',
  ]);
  expect(rows().map((li) => li.querySelector('.words')?.textContent)).toEqual(handshake.messages.map((message) => message[2]));
});

test('a row knows its lanes, its direction and its kind', () => {
  drawSequence(el, handshake);
  const shape = rows().map((li) => [li.style.getPropertyValue('--a'), li.style.getPropertyValue('--b'), li.getAttribute('data-way'), li.getAttribute('data-kind')]);
  expect(shape).toEqual([
    ['0', '1', 'right', null],
    ['0', '1', 'left', 'reply'],
    // A note lies over both lanes.
    ['0', '2', null, 'note'],
    ['0', '0', 'self', null],
    ['0', '1', 'right', null],
  ]);
});

test('the last actor loops on the side with room, and a note over one actor is centered on it', () => {
  drawSequence(el, {
    actors: ['A', 'B', 'C'],
    messages: [[2, 2, 'think', ''], [1, 1, 'aside', 'note'], [0, 0, 'first', 'note'], [0, 2, 'all', 'note'], [2, 0, '', 'reply']],
  });
  const [self, middle, first, all, back] = rows();
  expect(self.getAttribute('data-way')).toBe('self-left');
  expect([middle.style.getPropertyValue('--a'), middle.style.getPropertyValue('--b')]).toEqual(['0.5', '2.5']);
  expect([first.style.getPropertyValue('--a'), first.style.getPropertyValue('--b')]).toEqual(['0', '1.5']);
  expect([all.style.getPropertyValue('--a'), all.style.getPropertyValue('--b')]).toEqual(['0', '3']);
  expect(back.textContent).toBe('C replies to A');
  expect(box().getAttribute('aria-label')).toBe('Sequence');
  expect((el.querySelector('.sequence-name') as HTMLElement).hidden).toBe(true);
});

test('an actor sends to itself on the side of its line with more room', () => {
  const ways = (count: number) => {
    drawSequence(el, { actors: Array.from({ length: count }, (_, i) => 'Actor ' + i), messages: Array.from({ length: count }, (_, i): SequenceItem['messages'][number] => [i, i, 'waits', '']) });
    return rows().map((li) => li.getAttribute('data-way'));
  };
  expect(ways(1)).toEqual(['self']);
  expect(ways(2)).toEqual(['self', 'self-left']);
  expect(ways(4)).toEqual(['self', 'self', 'self-left', 'self-left']);
});

test('a long message is shown whole, on a plate that no lane runs through', () => {
  const long = 'Please hold the door until every one of the visitors has signed the book by the stairs';
  drawSequence(el, { actors: ['A', 'B', 'C'], messages: [[0, 1, long, ''], [1, 0, 'Fine', 'reply'], [0, 2, long, 'note']], mark: 1 });
  expect(rows().map((li) => li.hasAttribute('data-long'))).toEqual([true, false, false]);
  expect(rows()[0].querySelector('.words')?.textContent).toBe(long);
  // Nothing cuts it, whatever its row is: past, now or next.
  const words = sequenceStyles.split('\n').filter((line) => line.includes('.words') || line.trimStart().startsWith('--w:') || line.includes('text-align: center'));
  expect(words.join('\n')).not.toMatch(/line-clamp|ellipsis|overflow: hidden/);
  expect(sequenceStyles).toMatch(/\.words > span \{ display: inline-block;[^}]*background: var\(--tp-answer-ui-paper-used\)/);
});

test('words are text and never markup', () => {
  drawSequence(el, { label: '<b>x</b>', actors: ['<i>A</i>', 'B'], messages: [[0, 1, '<img src=x onerror=alert(1)>', '']] });
  expect(el.querySelector('b, i, img')).toBeNull();
  expect(rows()[0].querySelector('.words')?.textContent).toBe('<img src=x onerror=alert(1)>');
  expect(el.querySelector('.sequence-actors li')?.textContent).toBe('<i>A</i>');
});

test('a mark shows what happens now and what has not happened yet', () => {
  drawSequence(el, { ...handshake, mark: 1 });
  expect(rows().map((li) => li.getAttribute('data-at'))).toEqual(['past', 'now', 'next', 'next', 'next']);
  expect(rows().map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null, null, null]);
  // Nothing to step with, because nobody listens.
  expect(el.querySelector('.sequence-steps')).toBeNull();
  expect(rows().some((li) => li.hasAttribute('data-press'))).toBe(false);
  expect(box().hasAttribute('tabindex')).toBe(false);
  drawSequence(el, handshake);
  expect(rows().some((li) => li.hasAttribute('data-at') || li.hasAttribute('aria-current'))).toBe(false);
});

test('with a handler it has Previous and Next, and says the step and its message', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(1), { mark });
  const [back, next] = buttons();
  expect([back.textContent, next.textContent]).toEqual(['Previous', 'Next']);
  expect([back.type, next.type]).toEqual(['button', 'button']);
  expect(status().getAttribute('role')).toBe('status');
  expect(status().textContent).toBe('Step 2 of 5: Server replies to Client: ServerHello + key share');
  expect(status().querySelector('b')?.textContent).toBe('Step 2 of 5');
  next.click();
  expect(mark).toHaveBeenLastCalledWith(2);
  back.click();
  expect(mark).toHaveBeenLastCalledWith(0);
  expect(mark).toHaveBeenCalledTimes(2);
});

test('a button at its end says it is off, stays in place and does nothing', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(0), { mark });
  const [back, next] = buttons();
  expect(back.getAttribute('aria-disabled')).toBe('true');
  expect(back.disabled).toBe(false);
  expect(next.hasAttribute('aria-disabled')).toBe(false);
  back.click();
  expect(mark).not.toHaveBeenCalled();
  drawSequence(el, stepped(4), { mark });
  expect(buttons()).toEqual([back, next]);
  expect(back.hasAttribute('aria-disabled')).toBe(false);
  expect(next.getAttribute('aria-disabled')).toBe('true');
  next.click();
  expect(mark).not.toHaveBeenCalled();
  expect(status().textContent).toBe('Step 5 of 5: Client to Server: Finished');
});

test('arrow keys, Home and End step through it while it has the focus', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(2), { mark });
  expect(box().getAttribute('tabindex')).toBe('0');
  for (const [name, to] of [['ArrowDown', 3], ['ArrowRight', 3], ['ArrowUp', 1], ['ArrowLeft', 1], ['Home', 0], ['End', 4]] as const) {
    expect(key(name).defaultPrevented).toBe(true);
    expect(mark).toHaveBeenLastCalledWith(to);
  }
  expect(mark).toHaveBeenCalledTimes(6);
  // Other keys belong to the page.
  expect(key('a').defaultPrevented).toBe(false);
  expect(key('Tab').defaultPrevented).toBe(false);
  expect(mark).toHaveBeenCalledTimes(6);
});

test('a key at the end keeps the page still and moves nothing', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(4), { mark });
  expect(key('ArrowDown').defaultPrevented).toBe(true);
  expect(key('End').defaultPrevented).toBe(true);
  drawSequence(el, stepped(0), { mark });
  expect(key('ArrowUp').defaultPrevented).toBe(true);
  expect(key('Home').defaultPrevented).toBe(true);
  expect(mark).not.toHaveBeenCalled();
});

test('a message can be pressed to go to it', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(0), { mark });
  expect(rows().every((li) => li.hasAttribute('data-press'))).toBe(true);
  rows()[3].click();
  expect(mark).toHaveBeenCalledWith(3);
});

test('a disabled sequence shows its place and moves nowhere', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(2), { mark }, { disabled: true });
  expect(buttons().map((button) => button.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
  expect(status().textContent).toContain('Step 3 of 5');
  expect(rows().some((li) => li.hasAttribute('data-press'))).toBe(false);
  expect(box().hasAttribute('tabindex')).toBe(false);
  buttons().forEach((button) => button.click());
  rows()[0].click();
  expect(key('ArrowDown').defaultPrevented).toBe(false);
  expect(mark).not.toHaveBeenCalled();
  drawSequence(el, stepped(2), { mark });
  expect(buttons().some((button) => button.hasAttribute('aria-disabled'))).toBe(false);
  buttons()[1].click();
  expect(mark).toHaveBeenCalledWith(3);
});

test('stepping keeps every element, and the focus on the button that was pressed', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(0), { mark });
  const before = { rows: rows(), box: box(), buttons: buttons(), status: status(), actors: Array.from(el.querySelectorAll('.sequence-actors li')) };
  before.buttons[1].focus();
  for (const step of [1, 2, 3, 4]) drawSequence(el, stepped(step), { mark });
  expect(rows()).toEqual(before.rows);
  expect(box()).toBe(before.box);
  expect(buttons()).toEqual(before.buttons);
  expect(status()).toBe(before.status);
  expect(Array.from(el.querySelectorAll('.sequence-actors li'))).toEqual(before.actors);
  // Next is at its end now, and still has the focus.
  expect(document.activeElement).toBe(before.buttons[1]);
  expect(rows().map((li) => li.getAttribute('data-at'))).toEqual(['past', 'past', 'past', 'past', 'now']);
});

test('the words of a row are written again only when they change', () => {
  drawSequence(el, stepped(0), { mark: () => undefined });
  const words = rows()[1].querySelector('.words > span') as HTMLElement;
  const text = words.firstChild;
  const step = status().querySelector('b')?.firstChild;
  drawSequence(el, stepped(0), { mark: () => undefined });
  expect(words.firstChild).toBe(text);
  // The same step is not said twice.
  expect(status().querySelector('b')?.firstChild).toBe(step);
  drawSequence(el, { ...stepped(0), messages: handshake.messages.map((message, i) => (i === 1 ? [1, 0, 'HelloRetryRequest', 'reply'] : message)) }, { mark: () => undefined });
  expect(words.textContent).toBe('HelloRetryRequest');
});

test('more or fewer actors and messages change the same picture in place', () => {
  drawSequence(el, handshake);
  const [first] = rows();
  const lane = el.querySelector('.sequence-actors li');
  drawSequence(el, {
    actors: ['Browser', 'CDN', 'Origin'],
    messages: [[0, 1, 'GET /', ''], [1, 2, 'GET /', ''], [2, 1, '200', 'reply'], [1, 0, '200', 'reply'], [1, 1, 'Store', ''], [0, 2, 'done', 'note'], [0, 1, 'again', '']],
  });
  expect(rows()).toHaveLength(7);
  expect(rows()[0]).toBe(first);
  expect(el.querySelector('.sequence-actors li')).toBe(lane);
  expect(el.querySelectorAll('.sequence-actors li')).toHaveLength(3);
  expect(el.querySelectorAll('.sequence-lives span')).toHaveLength(3);
  expect(el.style.getPropertyValue('--lanes')).toBe('3');
  drawSequence(el, { actors: ['Only'], messages: [] });
  expect(rows()).toHaveLength(0);
  expect(el.querySelectorAll('.sequence-actors li')).toHaveLength(1);
  expect(el.querySelectorAll('.sequence-box')).toHaveLength(1);
});

test('the stepper comes and goes with the mark', () => {
  const mark = vi.fn();
  drawSequence(el, stepped(1), { mark });
  expect(buttons()).toHaveLength(2);
  drawSequence(el, handshake, { mark });
  expect(el.querySelector('.sequence-steps')).toBeNull();
  expect(key('ArrowDown').defaultPrevented).toBe(false);
  expect(mark).not.toHaveBeenCalled();
  drawSequence(el, stepped(1), { mark });
  expect(buttons()).toHaveLength(2);
  expect(el.lastElementChild?.className).toBe('sequence-steps');
});

test('a mark outside the messages is none, and nothing breaks', () => {
  const mark = vi.fn();
  expect(() => drawSequence(el, { ...handshake, mark: 9, scrub: true }, { mark })).not.toThrow();
  expect(el.querySelector('.sequence-steps')).toBeNull();
  expect(rows().some((li) => li.hasAttribute('data-at'))).toBe(false);
  expect(() => drawSequence(el, { actors: ['A'], messages: [], mark: 0, scrub: true }, { mark })).not.toThrow();
  expect(() => drawSequence(el, { actors: [], messages: [] })).not.toThrow();
  expect(() => drawSequence(el, { actors: ['A'], messages: [[0, 4, 'lost', '']] })).not.toThrow();
});

test('six actors and thirty-two messages are all drawn', () => {
  const actors = ['Browser', 'Gateway', 'Orders', 'Payments', 'Inventory', 'Email'];
  const messages = Array.from({ length: 32 }, (_, i): SequenceItem['messages'][number] => [i % 6, (i * 5 + 1) % 6, 'message ' + (i + 1), i % 4 === 3 ? 'reply' : '']);
  drawSequence(el, { actors, messages, mark: 31, scrub: true }, { mark: () => undefined });
  expect(rows()).toHaveLength(32);
  expect(el.querySelectorAll('.sequence-actors li')).toHaveLength(6);
  expect(status().querySelector('b')?.textContent).toBe('Step 32 of 32');
});

test('says in words who the actors are, every message in order and where it is now', () => {
  expect(describeSequence(stepped(2))).toBe(
    [
      'TLS 1.3 handshake',
      'Actors: Client, Server',
      '1. Client to Server: ClientHello + key share',
      '2. Server replies to Client: ServerHello + key share',
      '3. Note over Client and Server: Both sides derive the handshake keys',
      '4. Client to itself: Verify the certificate chain',
      '5. Client to Server: Finished',
      'Now at step 3 of 5',
    ].join('\n')
  );
  expect(describeSequence({ actors: ['A', 'B', 'C'], messages: [[0, 2, 'all', 'note'], [1, 1, '', 'note'], [2, 0, '', '']] })).toBe(
    'Actors: A, B, C\n1. Note over A to C: all\n2. Note over B\n3. C to A'
  );
});

test('only numbers the host worked out, and names it knows, are attributes', () => {
  drawSequence(el, stepped(1), { mark: () => undefined });
  const allowed = /^(class|style|dir|role|aria-label|aria-hidden|aria-current|aria-disabled|tabindex|type|data-lanes|data-kind|data-long|data-way|data-at|data-press|hidden)$/;
  for (const node of [el, ...Array.from(el.querySelectorAll('*'))])
    for (const { name } of Array.from(node.attributes)) expect(name).toMatch(allowed);
  for (const li of rows()) expect(li.getAttribute('style')).toMatch(/^--a: [\d.]+; --b: [\d.]+;$/);
});

test('the styles use theme colors, and answer forced colors and reduced motion', () => {
  expect(sequenceStyles).toContain('.tp-answer-ui-view .sequence');
  for (const line of sequenceStyles.split('\n').filter((line) => /^[.#\w[]/.test(line)))
    expect(line.startsWith('.tp-answer-ui-view ')).toBe(true);
  expect(sequenceStyles).toContain('@media (forced-colors: active)');
  expect(sequenceStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  for (const [, token] of sequenceStyles.matchAll(/--tp-answer-ui-([a-z-]+)-used/g))
    expect(['ink', 'paper', 'signal', 'muted', 'tint', 'line', 'good', 'warn', 'bad', 'info', 'mark', 'on-mark', 'radius']).toContain(token);
  // Lanes that cannot share the column get room, one rule for each count.
  expect(sequenceStyles.match(/@container/g)).toHaveLength(5);
});
