import { several } from './label-room.js';
import { disable } from './part.js';
import { fillRange } from './range-fill.js';

/** The control that walks a step through something: an algorithm, a sequence, a listing. */
export interface PlayerItem {
  /** Names the group. One short word, such as `Frame`, is also what a step is called. */
  readonly label: string;
  /** The current step, from 0. */
  readonly step: number;
  /** How many steps there are. */
  readonly count: number;
  /** What each step says, one for each. A step that says nothing is empty. */
  readonly captions?: readonly string[];
  /** Milliseconds a step, when the reader may let it run. */
  readonly play?: number;
  /** After the last step comes the first, and before the first the last. */
  readonly loop?: true;
  /** The reader walks the steps. */
  readonly change?: true;
  readonly disabled?: true;
}
/** What the reader can do with the player. */
export interface PlayerAct {
  /** Make this step the current one. */
  change?(step: number): void;
}

/** What a step is called: the label, where that is one short word. */
const nounOf = ({ label }: PlayerItem) => (/^\S{1,12}$/.test(label) ? label : 'Step');
const placeOf = (p: PlayerItem) => `${nounOf(p)} ${p.step + 1} of ${p.count}`;
const captionOf = (p: PlayerItem) => p.captions?.[p.step] ?? '';

/** Where the player is and what that step says, in plain words. */
export function describePlayer(p: PlayerItem): string {
  const caption = captionOf(p);
  const title = p.label === nounOf(p) ? '' : p.label + '. ';
  return title + placeOf(p) + (caption ? ': ' + caption : '');
}

/** The step after this one, or none after the last. With `loop` the first follows the last. */
export function playerNext(p: PlayerItem): number | undefined {
  if (p.step < p.count - 1) return p.step + 1;
  return p.loop && p.count > 1 ? 0 : undefined;
}
/** The step before this one, or none before the first. With `loop` the last comes before the first. */
export function playerPrevious(p: PlayerItem): number | undefined {
  if (p.step > 0) return p.step - 1;
  return p.loop && p.count > 1 ? p.count - 1 : undefined;
}
/** The step a key leads to, or none for a key that moves nothing. */
export function playerKey(p: PlayerItem, key: string): number | undefined {
  const to =
    key === 'ArrowRight'
      ? playerNext(p)
      : key === 'ArrowLeft'
      ? playerPrevious(p)
      : key === 'Home'
      ? 0
      : key === 'End'
      ? p.count - 1
      : undefined;
  return to === p.step ? undefined : to;
}

interface State {
  p: PlayerItem;
  act: PlayerAct;
  off: boolean;
  /** The wait for the next step, while it plays. */
  timer?: ReturnType<typeof setTimeout>;
  unwatch?: () => void;
  /** The step the clock asked for last and the step it asked from, until the answer shows that step. */
  asked?: readonly [to: number, from: number];
  /** How many beats it has waited for that. */
  waited: number;
  /** The tallest the caption has been, so the page below never jumps. */
  tall: number;
}
const states = new WeakMap<HTMLElement, State>();

// A host timer sends ordinary edits, which can restore even a suspended guest.
// Stop the timer at its source. Watch the whole answer so the reader can still
// follow a chart below the controls. Only playing answers share this observer.
const watches = new WeakMap<Document, ReturnType<typeof watchPlayers>>();
function watchPlayers(page: Document) {
  const active = new Map<Element, Set<HTMLElement>>();
  const observer = typeof IntersectionObserver === 'undefined' ? undefined :
    new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries)
        if (!isIntersecting) active.get(target)?.forEach(stopPlayer);
    });
  const hide = () => {
    if (page.hidden) active.forEach((players) => players.forEach(stopPlayer));
  };
  page.addEventListener('visibilitychange', hide);
  function watch(el: HTMLElement) {
    const block = el.closest('.tp-answer-ui') ?? el.closest('.tp-answer-ui-view') ?? el;
    const players = active.get(block) ?? new Set<HTMLElement>();
    if (!players.size) {
      active.set(block, players);
      observer?.observe(block);
    }
    players.add(el);
    return () => {
      players.delete(el);
      if (!players.size) {
        active.delete(block);
        observer?.unobserve(block);
      }
      if (!active.size) {
        observer?.disconnect();
        page.removeEventListener('visibilitychange', hide);
        watches.delete(page);
      }
    };
  }
  watches.set(page, watch);
  return watch;
}

/** Whether the player in this element is running. */
export const playerPlaying = (el: HTMLElement) => states.get(el)?.timer !== undefined;
/** Stop the player in this element. It also stops by itself once the element has left the page. */
export function stopPlayer(el: HTMLElement) {
  const state = states.get(el);
  if (!state || state.timer === undefined) return;
  clearTimeout(state.timer);
  state.timer = undefined;
  state.unwatch?.();
  state.unwatch = undefined;
  state.asked = undefined;
  showPlay(el, false);
}
/** How many beats the clock waits for an answer that has not shown the step it asked for, before it gives up. */
const patience = 3;
/** A reader who asked for less motion steps by hand: Play is then one step a press. */
const still = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ask the answer for a step, and remember it until the answer shows it. */
function ask(state: State, to: number) {
  state.asked = [to, state.p.step];
  state.waited = 0;
  state.act.change?.(to);
}
/**
 * One step on, and the wait for the one after it. The clock asks for one
 * step at a time: while the answer has yet to show the step it asked for, it
 * waits a beat and asks for nothing, so that steps never queue up. An answer
 * that does not follow for a few beats ends the play.
 */
function advance(el: HTMLElement) {
  const state = states.get(el);
  if (!state) return;
  // The beat that brought it here is spent. `stopPlayer` clears it away with the rest.
  const { play: pace } = state.p;
  if (!el.isConnected || state.off || pace === undefined || !state.act.change) return stopPlayer(el);
  const [to, from] = state.asked ?? [];
  // Still where it was asked from: the answer has not followed yet. Anywhere
  // else than the step asked for, the answer chose, and it goes on from there.
  const waiting = to !== undefined && state.p.step !== to && state.p.step === from;
  const next = waiting ? undefined : playerNext(state.p);
  if (waiting ? ++state.waited > patience : next === undefined) return stopPlayer(el);
  state.timer = setTimeout(() => advance(el), pace);
  if (next !== undefined) ask(state, next);
}
function play(el: HTMLElement) {
  const state = states.get(el);
  if (!state?.act.change || state.off || state.p.play === undefined) return;
  // At the end, Play starts over.
  const next = playerNext(state.p) ?? 0;
  if (still()) return next === state.p.step ? undefined : state.act.change(next);
  const page = el.ownerDocument;
  if (page.hidden) return;
  state.unwatch = (watches.get(page) ?? watchPlayers(page))(el);
  state.timer = setTimeout(() => advance(el), state.p.play);
  state.asked = undefined;
  showPlay(el, true);
  if (playerNext(state.p) === undefined) ask(state, 0);
}

const svg = 'http://www.w3.org/2000/svg';
// The signs on the buttons, each on a square of 20. They are the host's own.
const signs = {
  first: 'M5 4.5h2v11H5ZM15 5v10L8 10Z',
  previous: 'M12.6 4.4L14 5.8L9.8 10L14 14.2L12.6 15.6L7 10Z',
  next: 'M7.4 4.4L6 5.8L10.2 10L6 14.2L7.4 15.6L13 10Z',
  play: 'M6.5 4v12L16 10Z',
  pause: 'M5.5 4.5h3v11h-3ZM11.5 4.5h3v11h-3Z',
};
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
function button(name: keyof typeof signs) {
  const el = element('button', 'player-button');
  el.type = 'button';
  el.setAttribute('data-do', name);
  const sign = document.createElementNS(svg, 'svg');
  sign.setAttribute('viewBox', '0 0 20 20');
  sign.setAttribute('aria-hidden', 'true');
  sign.append(document.createElementNS(svg, 'path'));
  el.append(sign);
  return el;
}
const find = <E extends Element = HTMLElement>(el: Element, name: string) =>
  el.querySelector('.player-' + name) as E;
const press = (el: Element, name: string) =>
  el.querySelector(`[data-do='${name}']`) as HTMLButtonElement;
/** Write words only when they changed, so that they are said once. */
function say(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
/** The last button is Play, or Pause while it runs. */
function showPlay(el: HTMLElement, playing: boolean) {
  const toggle = press(el, 'play');
  el.toggleAttribute('data-playing', playing);
  toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  toggle.querySelector('path')?.setAttribute('d', playing ? signs.pause : signs.play);
}

/**
 * Draw a player into an element the caller made, and again on every frame.
 * Its buttons stay the same elements, so the focus stays on one in use.
 * `act.change` gets the step the reader went to. Play is the host's own
 * timer: it never starts by itself, and it stops at the last step, when the
 * reader does anything else with the player, when the view or the player is
 * switched off, when another player takes its element, when the answer does
 * not follow, and when the answer goes off screen or the page is hidden.
 */
export function drawPlayer(
  el: HTMLElement,
  p: PlayerItem,
  act: PlayerAct = {},
  options: { readonly disabled?: boolean } = {}
): void {
  const off = !!options.disabled || !!p.disabled || !act.change;
  el.classList.add('player');
  if (!find(el, 'row')) {
    const head = element('div', 'player-head');
    // The group has the name. Said twice it is noise.
    head.setAttribute('aria-hidden', 'true');
    const row = element('div', 'player-row');
    const at = element('span', 'player-at');
    // The widest it gets, so the buttons stay where they are. The status below says it.
    at.append(element('span', ''), element('span', ''));
    at.setAttribute('aria-hidden', 'true');
    row.append(button('first'), button('previous'), at, button('next'), button('play'));
    const rail = element('div', 'player-rail');
    const track = element('input', 'player-track');
    track.type = 'range';
    track.min = '1';
    track.step = '1';
    rail.append(element('span', 'player-ticks'), track);
    // Steps go from left to right on every page, as numbers do.
    row.dir = rail.dir = 'ltr';
    const words = element('div', 'player-words');
    const said = element('p', 'player-caption');
    // The step and what it says are one thing to hear.
    said.setAttribute('role', 'status');
    said.append(element('span', 'player-said'), element('span', ''));
    words.append(element('span', 'player-room'), said);
    words.children[0].setAttribute('aria-hidden', 'true');
    el.setAttribute('role', 'group');
    el.replaceChildren(head, row, rail, words);
  }
  const was = states.get(el);
  const state: State = { ...was, p, act, off, waited: was?.waited ?? 0, tall: was?.tall ?? 0 };
  states.set(el, state);
  // Another player in the same element starts with a caption of its own height, and at rest.
  const other = !!was && (was.p.count !== p.count || was.p.label !== p.label);
  if (other) state.tall = 0;
  // It has nothing left to play, or nobody to play it for.
  if (state.timer !== undefined && (other || off || p.play === undefined || playerNext(p) === undefined)) stopPlayer(el);
  const noun = nounOf(p);
  const send = (step: number | undefined) => {
    stopPlayer(el);
    if (step !== undefined && step !== p.step && !off) act.change?.(step);
  };

  el.setAttribute('aria-label', p.label);
  const head = find(el, 'head');
  say(head, p.label === noun ? '' : p.label);
  head.hidden = p.label === noun;

  const [room, shown] = Array.from(find(el, 'at').children);
  say(room, `${noun} ${p.count} of ${p.count}`);
  say(shown, placeOf(p));

  const buttons = { first: press(el, 'first'), previous: press(el, 'previous'), next: press(el, 'next'), play: press(el, 'play') };
  const leads = { first: p.step > 0 ? 0 : undefined, previous: playerPrevious(p), next: playerNext(p) };
  for (const name of ['first', 'previous', 'next'] as const) {
    const control = buttons[name];
    control.setAttribute('aria-label', name[0].toUpperCase() + name.slice(1) + ' ' + noun.toLowerCase());
    control.querySelector('path')?.setAttribute('d', signs[name]);
    // One in use that has nowhere to go keeps the focus, and does nothing.
    disable(control, off || leads[name] === undefined);
    control.onclick = () => {
      if (!control.hasAttribute('aria-disabled')) send(leads[name]);
    };
  }
  // Few steps need no way back to the first: Previous is as near.
  buttons.first.hidden = p.count <= 5;
  buttons.play.hidden = p.play === undefined;
  showPlay(el, state.timer !== undefined);
  disable(buttons.play, off || p.count < 2);
  buttons.play.onclick = () => {
    if (buttons.play.hasAttribute('aria-disabled')) return;
    if (playerPlaying(el)) stopPlayer(el);
    else play(el);
  };

  const rail = find(el, 'rail');
  const track = find<HTMLInputElement>(el, 'track');
  rail.hidden = p.count < 2;
  track.max = String(p.count);
  track.value = String(p.step + 1);
  track.disabled = off;
  track.setAttribute('aria-label', noun);
  track.setAttribute('aria-valuetext', placeOf(p));
  track.oninput = () => send(track.valueAsNumber - 1);
  fillRange(track);
  // A tick for each step, where they are few enough to tell apart.
  const ticks = several(find(el, 'ticks'), p.count <= 12 ? p.count : 0, () => element('span', ''));
  ticks.forEach((tick, i) => {
    tick.style.setProperty('--at', String(i / (p.count - 1 || 1)));
    tick.toggleAttribute('data-done', i <= p.step);
  });

  el.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || off) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    // The track would take the key as well.
    e.preventDefault();
    send(playerKey(p, e.key));
  };

  const words = find(el, 'words');
  const caption = captionOf(p);
  const longest = (p.captions ?? []).reduce((long, text) => (text.length > long.length ? text : long), '');
  words.toggleAttribute('data-empty', !p.captions);
  say(find(el, 'room'), longest);
  const [place, text] = Array.from(find(el, 'caption').children);
  say(place, placeOf(p) + (caption ? ': ' : ''));
  say(text, caption);
  // The longest caption holds the room. One that wraps to more lines keeps what it took.
  words.style.minHeight = '';
  state.tall = Math.max(state.tall, words.offsetHeight);
  words.style.minHeight = state.tall ? state.tall + 'px' : '';
}
