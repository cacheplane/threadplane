// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  describePlayer,
  drawPlayer,
  playerKey,
  playerNext,
  playerPlaying,
  playerPrevious,
  stopPlayer,
  type PlayerAct,
  type PlayerItem,
} from './player.js';
import { playerStyles } from './player-styles.js';

const search = ['Start: lo = 0, hi = 6', 'mid = 3: 12 is too small', 'lo = 4', 'mid = 5: 31 is too large', 'hi = 4', 'mid = 4: found 23', 'Done'];
const seven: PlayerItem = { label: 'Step', step: 2, count: 7, captions: search };
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
const does = (el: Element, name: string) => one<HTMLButtonElement>(el, `[data-do='${name}']`);
const key = (el: Element, name: string, more: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(event);
  return event.defaultPrevented;
};
/** A player whose answer keeps the step, as a block does: every change draws it again. */
function mount(first: PlayerItem, options?: Parameters<typeof drawPlayer>[3]) {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  const state = { p: first, steps: [] as number[] };
  const act: PlayerAct = {
    change(step) {
      state.steps.push(step);
      state.p = { ...state.p, step };
      drawPlayer(el, state.p, act, options);
    },
  };
  drawPlayer(el, first, act, options);
  return { el, state, act };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  document.querySelectorAll<HTMLElement>('.player').forEach(stopPlayer);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('one row: Previous, where it is, Next, and a track under it', () => {
  const { el } = mount(seven);
  expect(el.className).toBe('player');
  expect(el.getAttribute('role')).toBe('group');
  expect(el.getAttribute('aria-label')).toBe('Step');
  const row = one(el, '.player-row');
  expect(Array.from(row.children, (child) => child.getAttribute('data-do') ?? child.className)).toEqual(['first', 'previous', 'player-at', 'next', 'play']);
  // Steps go from left to right on a page that reads the other way too.
  expect([row.dir, one(el, '.player-rail').dir]).toEqual(['ltr', 'ltr']);
  expect(all<HTMLButtonElement>(el, 'button').every((button) => button.type === 'button')).toBe(true);
  expect(all(el, 'button').map((button) => [button.getAttribute('aria-label'), button.hidden])).toEqual([
    ['First step', false],
    ['Previous step', false],
    ['Next step', false],
    ['Play', true],
  ]);
  // Each has a sign the host drew, and no words of the answer.
  expect(all(el, 'button').every((button) => button.textContent === '' && !!button.querySelector('svg[aria-hidden] path[d]'))).toBe(true);
  // The reader counts from 1. The room is that of the last step, so nothing moves.
  expect(Array.from(one(el, '.player-at').children, (child) => child.textContent)).toEqual(['Step 7 of 7', 'Step 3 of 7']);
  expect(one(el, '.player-at').getAttribute('aria-hidden')).toBe('true');
  // A name that is what a step is called is not written above it as well.
  expect(one(el, '.player-head').hidden).toBe(true);
});

test('the way back to the first step is there for more than five steps', () => {
  expect(does(mount({ label: 'Step', step: 1, count: 5 }).el, 'first').hidden).toBe(true);
  expect(does(mount({ label: 'Step', step: 1, count: 6 }).el, 'first').hidden).toBe(false);
});

test('the caption of the step is a status, with where it is before it', () => {
  const { el, act } = mount(seven);
  const status = one(el, '.player-caption');
  expect(status.getAttribute('role')).toBe('status');
  expect(status.textContent).toBe('Step 3 of 7: lo = 4');
  expect(Array.from(status.children, (child) => [child.className, child.textContent])).toEqual([
    ['player-said', 'Step 3 of 7: '],
    ['', 'lo = 4'],
  ]);
  // The longest caption holds the room for all of them.
  const room = one(el, '.player-room');
  expect(room.textContent).toBe('mid = 3: 12 is too small');
  expect(room.getAttribute('aria-hidden')).toBe('true');
  act.change?.(3);
  expect(status.textContent).toBe('Step 4 of 7: mid = 5: 31 is too large');
  expect(one(el, '.player-caption')).toBe(status);
});

test('without captions the status still says where it is', () => {
  const { el, act } = mount({ label: 'Step', step: 0, count: 3 });
  expect(one(el, '.player-words').hasAttribute('data-empty')).toBe(true);
  expect(one(el, '.player-caption').textContent).toBe('Step 1 of 3');
  act.change?.(1);
  expect(one(el, '.player-caption').textContent).toBe('Step 2 of 3');
  // A step that says nothing has no colon after it.
  const quiet = mount({ label: 'Step', step: 1, count: 2, captions: ['Go', ''] }).el;
  expect(one(quiet, '.player-caption').textContent).toBe('Step 2 of 2');
  expect(one(quiet, '.player-words').hasAttribute('data-empty')).toBe(false);
});

test('one short word is what a step is called, and a longer label is a title', () => {
  const frame = mount({ label: 'Frame', step: 0, count: 3 }).el;
  expect(one(frame, '.player-at').lastElementChild?.textContent).toBe('Frame 1 of 3');
  expect(all(frame, 'button').map((button) => button.getAttribute('aria-label'))).toEqual(['First frame', 'Previous frame', 'Next frame', 'Play']);
  expect(one(frame, '.player-track').getAttribute('aria-label')).toBe('Frame');
  const titled = mount({ label: 'Binary search for 23', step: 0, count: 3 }).el;
  expect(titled.getAttribute('aria-label')).toBe('Binary search for 23');
  const head = one(titled, '.player-head');
  expect([head.hidden, head.textContent, head.getAttribute('aria-hidden')]).toEqual([false, 'Binary search for 23', 'true']);
  expect(one(titled, '.player-at').lastElementChild?.textContent).toBe('Step 1 of 3');
});

test('Previous is off at the first step and Next at the last', () => {
  const { el, state, act } = mount({ ...seven, step: 0 });
  const off = () => ['first', 'previous', 'next'].map((name) => does(el, name).disabled);
  expect(off()).toEqual([true, true, false]);
  does(el, 'next').click();
  expect(state.steps).toEqual([1]);
  expect(off()).toEqual([false, false, false]);
  does(el, 'previous').click();
  expect(state.steps).toEqual([1, 0]);
  act.change?.(6);
  expect(off()).toEqual([false, false, true]);
  does(el, 'first').click();
  expect(state.p.step).toBe(0);
});

test('with loop the ends lead to each other', () => {
  const { el, state } = mount({ ...seven, step: 6, loop: true });
  expect(does(el, 'next').disabled).toBe(false);
  does(el, 'next').click();
  expect(state.p.step).toBe(0);
  expect(does(el, 'previous').disabled).toBe(false);
  // The first step has no way back to itself.
  expect(does(el, 'first').disabled).toBe(true);
  does(el, 'previous').click();
  expect(state.p.step).toBe(6);
});

test('Next in use stays where the focus is when it turns off at the last step', () => {
  const { el, state } = mount({ ...seven, step: 5 });
  const next = does(el, 'next');
  next.focus();
  next.click();
  expect(state.p.step).toBe(6);
  expect(document.activeElement).toBe(next);
  expect(next.disabled).toBe(false);
  expect(next.getAttribute('aria-disabled')).toBe('true');
  // It does nothing more.
  next.click();
  expect(state.steps).toEqual([6]);
  // Once the reader leaves it, it is off like any other.
  does(el, 'previous').focus();
  expect(next.disabled).toBe(true);
  expect(next.hasAttribute('aria-disabled')).toBe(false);
  // Back from the end it is on again, the same element.
  does(el, 'previous').click();
  expect(does(el, 'next')).toBe(next);
  expect(next.disabled).toBe(false);
});

test('arrow keys step from anywhere in the group, and Home and End go to the ends', () => {
  const { el, state } = mount(seven);
  const next = does(el, 'next');
  next.focus();
  expect(key(next, 'ArrowRight')).toBe(true);
  expect(key(next, 'ArrowRight')).toBe(true);
  expect(key(does(el, 'previous'), 'ArrowLeft')).toBe(true);
  expect(key(one(el, '.player-track'), 'End')).toBe(true);
  expect(key(el, 'Home')).toBe(true);
  expect(state.steps).toEqual([3, 4, 3, 6, 0]);
  // At an end the key is taken and moves nothing.
  expect(key(el, 'ArrowLeft')).toBe(true);
  expect(key(el, 'Home')).toBe(true);
  expect(state.steps).toHaveLength(5);
  // Other keys and shortcuts are the browser's.
  expect(['Tab', 'Enter', ' ', 'ArrowUp', 'a'].map((name) => key(el, name))).toEqual(Array(5).fill(false));
  expect(key(el, 'ArrowRight', { altKey: true })).toBe(false);
  expect(key(el, 'ArrowRight', { metaKey: true })).toBe(false);
  expect(state.steps).toHaveLength(5);
  expect(document.activeElement).toBe(next);
});

test('the track is a slider that says where it is, with a tick for each of a few steps', () => {
  const { el, state } = mount(seven);
  const track = one<HTMLInputElement>(el, '.player-track');
  expect([track.type, track.min, track.max, track.step, track.value]).toEqual(['range', '1', '7', '1', '3']);
  expect(track.getAttribute('aria-label')).toBe('Step');
  expect(track.getAttribute('aria-valuetext')).toBe('Step 3 of 7');
  expect(track.style.getPropertyValue('--filled')).toBe(String(2 / 6));
  const ticks = all(el, '.player-ticks > span');
  expect(ticks.map((tick) => tick.style.getPropertyValue('--at'))).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => String(i / 6)));
  expect(ticks.map((tick) => tick.hasAttribute('data-done'))).toEqual([true, true, true, false, false, false, false]);
  track.value = '6';
  track.dispatchEvent(new Event('input', { bubbles: true }));
  expect(state.steps).toEqual([5]);
  expect(track.getAttribute('aria-valuetext')).toBe('Step 6 of 7');
  expect(all(el, '.player-ticks > span').slice(0, 7)).toEqual(ticks);
});

test('many steps have a track without ticks, and one step has none', () => {
  expect(all(mount({ label: 'Step', step: 3, count: 12 }).el, '.player-ticks > span')).toHaveLength(12);
  const forty = mount({ label: 'Step', step: 12, count: 40 }).el;
  expect(all(forty, '.player-ticks > span')).toHaveLength(0);
  expect(one(forty, '.player-at').lastElementChild?.textContent).toBe('Step 13 of 40');
  expect(one(forty, '.player-rail').hidden).toBe(false);
  const single = mount({ label: 'Step', step: 0, count: 1, play: 900 }).el;
  expect(one(single, '.player-rail').hidden).toBe(true);
  expect(['previous', 'next', 'play'].map((name) => does(single, name).disabled)).toEqual([true, true, true]);
});

test('two steps', () => {
  const { el, state } = mount({ label: 'Step', step: 0, count: 2, captions: ['Before', 'After'] });
  expect(does(el, 'first').hidden).toBe(true);
  expect(all(el, '.player-ticks > span').map((tick) => tick.style.getPropertyValue('--at'))).toEqual(['0', '1']);
  does(el, 'next').click();
  expect(state.p.step).toBe(1);
  expect(one(el, '.player-caption').textContent).toBe('Step 2 of 2: After');
  expect(does(el, 'next').disabled || does(el, 'next').hasAttribute('aria-disabled')).toBe(true);
});

test('Play steps on the clock of the host, and stops at the last step', () => {
  const { el, state } = mount({ ...seven, step: 4, play: 900 });
  const toggle = does(el, 'play');
  expect([toggle.hidden, toggle.getAttribute('aria-label')]).toEqual([false, 'Play']);
  // It never starts by itself.
  vi.advanceTimersByTime(5000);
  expect(state.steps).toEqual([]);
  expect(playerPlaying(el)).toBe(false);
  toggle.click();
  expect(playerPlaying(el)).toBe(true);
  expect(toggle.getAttribute('aria-label')).toBe('Pause');
  expect(el.hasAttribute('data-playing')).toBe(true);
  expect(toggle.querySelector('path')?.getAttribute('d')).toMatch(/^M5\.5/);
  vi.advanceTimersByTime(899);
  expect(state.steps).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(state.steps).toEqual([5]);
  vi.advanceTimersByTime(900);
  expect(state.steps).toEqual([5, 6]);
  // The last step is drawn, and it has stopped.
  expect(playerPlaying(el)).toBe(false);
  expect(toggle.getAttribute('aria-label')).toBe('Play');
  expect(el.hasAttribute('data-playing')).toBe(false);
  vi.advanceTimersByTime(5000);
  expect(state.steps).toEqual([5, 6]);
  expect(vi.getTimerCount()).toBe(0);
  // The same button all along.
  expect(does(el, 'play')).toBe(toggle);
});

test('Play at the last step starts over', () => {
  const { el, state } = mount({ ...seven, step: 6, play: 400 });
  does(el, 'play').click();
  expect(state.steps).toEqual([0]);
  expect(playerPlaying(el)).toBe(true);
  vi.advanceTimersByTime(800);
  expect(state.steps).toEqual([0, 1, 2]);
});

test('with loop it goes round until the reader stops it', () => {
  const { el, state } = mount({ label: 'Step', step: 1, count: 3, play: 300, loop: true });
  does(el, 'play').click();
  vi.advanceTimersByTime(1500);
  expect(state.steps).toEqual([2, 0, 1, 2, 0]);
  expect(playerPlaying(el)).toBe(true);
  does(el, 'play').click();
  expect(playerPlaying(el)).toBe(false);
  vi.advanceTimersByTime(1500);
  expect(state.steps).toHaveLength(5);
});

test.each(['previous', 'next', 'first'])('pressing %s stops it', (name) => {
  const { el, state } = mount({ ...seven, play: 500 });
  does(el, 'play').click();
  does(el, name).click();
  expect(playerPlaying(el)).toBe(false);
  expect(does(el, 'play').getAttribute('aria-label')).toBe('Play');
  const sent = state.steps.length;
  expect(sent).toBe(1);
  vi.advanceTimersByTime(3000);
  expect(state.steps).toHaveLength(sent);
});

test('a key and the track stop it as well', () => {
  const { el, state } = mount({ ...seven, play: 500 });
  does(el, 'play').click();
  key(el, 'ArrowRight');
  expect(playerPlaying(el)).toBe(false);
  does(el, 'play').click();
  const track = one<HTMLInputElement>(el, '.player-track');
  track.value = '1';
  track.dispatchEvent(new Event('input', { bubbles: true }));
  expect(playerPlaying(el)).toBe(false);
  vi.advanceTimersByTime(3000);
  expect(state.steps).toEqual([3, 0]);
});

test('it stops when the view is switched off, when it leaves the page and when it is told to', () => {
  const off = mount({ ...seven, play: 500 });
  does(off.el, 'play').click();
  drawPlayer(off.el, off.state.p, off.act, { disabled: true });
  expect(playerPlaying(off.el)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);

  const gone = mount({ ...seven, play: 500 });
  does(gone.el, 'play').click();
  gone.el.remove();
  vi.advanceTimersByTime(2000);
  expect(gone.state.steps).toEqual([]);
  expect(playerPlaying(gone.el)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);

  const told = mount({ ...seven, play: 500 });
  does(told.el, 'play').click();
  stopPlayer(told.el);
  expect(playerPlaying(told.el)).toBe(false);
  vi.advanceTimersByTime(2000);
  expect(told.state.steps).toEqual([]);
  // Nothing to stop is no error.
  stopPlayer(document.createElement('div'));

  // An answer that takes play away stops it too.
  const taken = mount({ ...seven, play: 500 });
  does(taken.el, 'play').click();
  drawPlayer(taken.el, { ...seven }, taken.act);
  expect(playerPlaying(taken.el)).toBe(false);
  expect(does(taken.el, 'play').hidden).toBe(true);
});

test('an answer that is slow to draw is asked for one step at a time, and never twice for the same', () => {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  const change = vi.fn();
  drawPlayer(el, { ...seven, play: 300 }, { change });
  does(el, 'play').click();
  vi.advanceTimersByTime(900);
  // Three beats and one step asked for: the clock waits for the answer, so nothing queues up.
  expect(change.mock.calls).toEqual([[3]]);
  expect(playerPlaying(el)).toBe(true);
  // The answer draws it, and the next beat asks for the step after. The pace of the frame that is drawn counts.
  drawPlayer(el, { ...seven, step: 3, play: 1000 }, { change });
  vi.advanceTimersByTime(300);
  expect(change.mock.calls).toEqual([[3], [4]]);
  drawPlayer(el, { ...seven, step: 4, play: 1000 }, { change });
  vi.advanceTimersByTime(999);
  expect(change).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1);
  expect(change.mock.calls).toEqual([[3], [4], [5]]);
  stopPlayer(el);
  expect(vi.getTimerCount()).toBe(0);
});

test('an answer that does not follow ends the play', () => {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  const change = vi.fn();
  drawPlayer(el, { ...seven, play: 300 }, { change });
  does(el, 'play').click();
  // It asks once, waits three beats more, and gives up on the one after.
  vi.advanceTimersByTime(1200);
  expect(playerPlaying(el)).toBe(true);
  vi.advanceTimersByTime(300);
  expect(playerPlaying(el)).toBe(false);
  expect(does(el, 'play').getAttribute('aria-label')).toBe('Play');
  expect(change.mock.calls).toEqual([[3]]);
  expect(vi.getTimerCount()).toBe(0);
  // A frame that says the same again while it waits changes nothing about that.
  does(el, 'play').click();
  vi.advanceTimersByTime(300);
  drawPlayer(el, { ...seven, play: 300 }, { change });
  vi.advanceTimersByTime(1200);
  expect(playerPlaying(el)).toBe(false);
  expect(change.mock.calls).toEqual([[3], [3]]);
});

test('an answer that goes elsewhere while it plays is followed from there', () => {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  const change = vi.fn();
  drawPlayer(el, { ...seven, play: 300 }, { change });
  does(el, 'play').click();
  vi.advanceTimersByTime(300);
  expect(change.mock.calls).toEqual([[3]]);
  // The answer starts over, as when the reader changes what is walked.
  drawPlayer(el, { ...seven, step: 0, play: 300 }, { change });
  vi.advanceTimersByTime(300);
  expect(change.mock.calls).toEqual([[3], [1]]);
  // And to the last step: there is nothing after it to play.
  drawPlayer(el, { ...seven, step: 6, play: 300 }, { change });
  expect(playerPlaying(el)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

test('another player in the same element is at rest, and so is one that is switched off itself', () => {
  const { el, act, state } = mount({ ...seven, play: 500 });
  does(el, 'play').click();
  drawPlayer(el, { label: 'Step', step: 0, count: 4, play: 500 }, act);
  expect(playerPlaying(el)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  does(el, 'play').click();
  expect(playerPlaying(el)).toBe(true);
  drawPlayer(el, { label: 'Step', step: 0, count: 4, play: 500, disabled: true }, act);
  expect(playerPlaying(el)).toBe(false);
  expect(does(el, 'play').disabled).toBe(true);
  vi.advanceTimersByTime(3000);
  expect(state.steps).toEqual([]);
});

test('it never starts by itself: a player that is only drawn has no clock', () => {
  mount({ ...seven, play: 300, loop: true });
  mount({ ...seven, play: 300 }, { disabled: true });
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(5000);
  expect(vi.getTimerCount()).toBe(0);
});

test('a reader who asked for less motion steps by hand: Play is one step a press', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
  const { el, state } = mount({ ...seven, step: 5, play: 500 });
  const toggle = does(el, 'play');
  toggle.click();
  expect(state.steps).toEqual([6]);
  expect(playerPlaying(el)).toBe(false);
  expect(toggle.getAttribute('aria-label')).toBe('Play');
  vi.advanceTimersByTime(3000);
  expect(state.steps).toEqual([6]);
  // At the end the next press starts over.
  toggle.click();
  expect(state.steps).toEqual([6, 0]);
  expect(vi.getTimerCount()).toBe(0);
});

test('a view that is switched off shows where it is and takes nothing', () => {
  const { el, state, act } = mount({ ...seven, play: 500 });
  const next = does(el, 'next');
  next.focus();
  drawPlayer(el, state.p, act, { disabled: true });
  expect(['first', 'previous', 'play'].map((name) => does(el, name).disabled)).toEqual([true, true, true]);
  // The one in use keeps the focus.
  expect([document.activeElement === next, next.disabled, next.getAttribute('aria-disabled')]).toEqual([true, false, 'true']);
  expect(one<HTMLInputElement>(el, '.player-track').disabled).toBe(true);
  next.click();
  does(el, 'play').click();
  expect(key(el, 'ArrowRight')).toBe(false);
  vi.advanceTimersByTime(3000);
  expect(state.steps).toEqual([]);
  expect(one(el, '.player-caption').textContent).toBe('Step 3 of 7: lo = 4');
  // Switched on again it takes a press.
  drawPlayer(el, state.p, act);
  next.click();
  expect(state.steps).toEqual([3]);
  // Without anything to call it is off as well.
  const read = document.createElement('div');
  drawPlayer(read, seven);
  expect(all<HTMLButtonElement>(read, 'button').every((button) => button.disabled)).toBe(true);
});

test('the same elements take a very different player', () => {
  const { el, act } = mount(seven);
  const kept = [el.firstElementChild, ...all(el, 'button, input, .player-caption, .player-at')];
  drawPlayer(el, { label: 'Frames of the four-bar linkage', step: 39, count: 40, play: 300, loop: true }, act);
  expect([el.firstElementChild, ...all(el, 'button, input, .player-caption, .player-at')]).toEqual(kept);
  expect(el.getAttribute('aria-label')).toBe('Frames of the four-bar linkage');
  expect(one(el, '.player-head').hidden).toBe(false);
  expect(one(el, '.player-at').lastElementChild?.textContent).toBe('Step 40 of 40');
  expect(all(el, '.player-ticks > span')).toHaveLength(0);
  expect(does(el, 'play').hidden).toBe(false);
  expect(does(el, 'next').disabled).toBe(false);
  expect(one(el, '.player-words').hasAttribute('data-empty')).toBe(true);
  expect(one(el, '.player-room').textContent).toBe('');
  drawPlayer(el, { label: 'Step', step: 0, count: 2, captions: ['a', 'b'] }, act);
  expect([el.firstElementChild, ...all(el, 'button, input, .player-caption, .player-at')]).toEqual(kept);
  expect(one(el, '.player-caption').textContent).toBe('Step 1 of 2: a');
  expect(all(el, '.player-ticks > span')).toHaveLength(2);
  expect(does(el, 'play').hidden).toBe(true);
});

test('the helpers say where a step leads', () => {
  const at = (step: number, loop?: true): PlayerItem => ({ label: 'Step', step, count: 4, loop });
  expect([0, 1, 3].map((step) => playerNext(at(step)))).toEqual([1, 2, undefined]);
  expect([0, 1, 3].map((step) => playerPrevious(at(step)))).toEqual([undefined, 0, 2]);
  expect([playerNext(at(3, true)), playerPrevious(at(0, true))]).toEqual([0, 3]);
  // One step leads nowhere, loop or not.
  expect([playerNext({ label: 'Step', step: 0, count: 1, loop: true }), playerPrevious({ label: 'Step', step: 0, count: 1, loop: true })]).toEqual([undefined, undefined]);
  expect(['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter'].map((name) => playerKey(at(1), name))).toEqual([2, 0, 0, 3, undefined]);
  expect(['ArrowLeft', 'Home'].map((name) => playerKey(at(0), name))).toEqual([undefined, undefined]);
  expect(['ArrowRight', 'End'].map((name) => playerKey(at(3), name))).toEqual([undefined, undefined]);
  expect([playerKey(at(3, true), 'ArrowRight'), playerKey(at(0, true), 'ArrowLeft')]).toEqual([0, 3]);
});

test('where it is and what the step says, in plain words', () => {
  expect(describePlayer(seven)).toBe('Step 3 of 7: lo = 4');
  expect(describePlayer({ ...seven, step: 1 })).toBe('Step 2 of 7: mid = 3: 12 is too small');
  expect(describePlayer({ label: 'Frame', step: 0, count: 12 })).toBe('Frame 1 of 12');
  expect(describePlayer({ label: 'TLS handshake', step: 1, count: 2, captions: ['ClientHello', 'ServerHello'] })).toBe(
    'TLS handshake. Step 2 of 2: ServerHello'
  );
});

test('the style sheet is scoped to the player, and covers every reader', () => {
  const rules = playerStyles.split('\n').filter((line) => /^[^\s@}/]/.test(line));
  expect(rules.length).toBeGreaterThan(12);
  for (const rule of rules) expect(rule.startsWith('.tp-answer-ui-view .player'), rule).toBe(true);
  for (const rule of playerStyles.split('\n').filter((line) => /^\s+\.tp-/.test(line)))
    expect(rule.trimStart().startsWith('.tp-answer-ui-view .player'), rule).toBe(true);
  expect(playerStyles).toContain('@media (forced-colors: active)');
  expect(playerStyles).toContain('@media (forced-colors: none)');
  expect(playerStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(playerStyles).toContain('@media (hover: hover)');
  // Nothing moves outside the rule for readers who have not asked for less motion.
  expect(playerStyles.split('@media (prefers-reduced-motion: no-preference)')[0]).not.toMatch(/transition|animation/);
  // Only the theme's own paints.
  const paints = new Set(playerStyles.match(/--tp-answer-ui-[a-z-]+/g));
  expect([...paints].sort()).toEqual(['ink', 'line', 'mark', 'muted', 'on-signal', 'paper', 'radius', 'signal', 'tint'].map((name) => `--tp-answer-ui-${name}-used`));
  // A button is at least 24 pixels to touch, and so is the track.
  expect(playerStyles).toContain('width: 40px; height: 40px');
  expect(playerStyles).toMatch(/player-rail \{[^}]*height: 24px/);
});
