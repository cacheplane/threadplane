import { fitTogether } from './label-room.js';

/** Actors side by side and what they send each other, in the order of time. */
export interface SequenceItem {
  readonly label?: string;
  readonly actors: readonly string[];
  /** Who sends to whom, by position, the words, and `reply`, `note` or `''` for a call. */
  readonly messages: readonly (readonly [from: number, to: number, text: string, kind: '' | 'reply' | 'note'])[];
  /** The position of the message that happens now. Those after it are dimmed. */
  readonly mark?: number;
  /** The person can move the mark. */
  readonly scrub?: true;
}
export interface SequenceActions {
  /** The person went to the message at this position. */
  mark?(step: number): void;
}

function part<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, ...children: Node[]) {
  const el = document.createElement(tag);
  el.className = name;
  el.append(...children);
  return el;
}
/** As many children as there are things to show: the first ones stay as they are. */
function fill<T extends Element>(parent: Element, count: number, create: () => T) {
  while (parent.children.length > count) parent.lastElementChild?.remove();
  while (parent.children.length < count) parent.append(create());
  return Array.from(parent.children) as T[];
}
const set = (el: Element, name: string, value?: string | number | false) =>
  value === undefined || value === false ? el.removeAttribute(name) : el.setAttribute(name, String(value));
/** New words only. The same ones again would be read out again. */
const say = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

/** Who a message is from and for, in words. */
function between({ actors, messages }: SequenceItem, i: number) {
  const [from, to, , kind] = messages[i];
  const [a, b] = [actors[from], actors[to]];
  if (kind === 'note') return 'Note over ' + (from === to ? a : a + (Math.abs(from - to) > 1 ? ' to ' : ' and ') + b);
  if (from === to) return a + ' to itself';
  return a + (kind === 'reply' ? ' replies to ' : ' to ') + b;
}
const phrase = (p: SequenceItem, i: number) => between(p, i) + (p.messages[i][2] ? ': ' + p.messages[i][2] : '');

/** A sequence in lines of plain words: the actors, every message in order, and where it is now. */
export const describeSequence = (p: SequenceItem) =>
  [
    ...(p.label ? [p.label] : []),
    'Actors: ' + p.actors.join(', '),
    ...p.messages.map((_, i) => `${i + 1}. ${phrase(p, i)}`),
    ...(p.mark === undefined ? [] : [`Now at step ${p.mark + 1} of ${p.messages.length}`]),
  ].join('\n');

interface Drawn {
  name: HTMLElement;
  actors: HTMLElement;
  box: HTMLElement;
  field: HTMLElement;
  lives: HTMLElement;
  rows: HTMLElement;
  /** The mark that was drawn last, and whether keys move it. */
  mark?: number;
  keys: boolean;
}
const drawn = new WeakMap<HTMLElement, Drawn>();

function build(el: HTMLElement): Drawn {
  const name = part('div', 'sequence-name');
  const actors = part('ul', 'sequence-actors');
  const lives = part('div', 'sequence-lives');
  const rows = part('ol', 'sequence-rows');
  const field = part('div', 'sequence-field', lives, rows);
  const box = part('div', 'sequence-box', field);
  actors.setAttribute('aria-label', 'Actors');
  lives.setAttribute('aria-hidden', 'true');
  box.setAttribute('role', 'group');
  // Time goes down and the actors stand from left to right on every page.
  actors.dir = box.dir = 'ltr';
  el.classList.add('sequence');
  el.replaceChildren(name, actors, box);
  // The names stay above their lines when the picture is moved sideways.
  box.onscroll = () => {
    actors.scrollLeft = box.scrollLeft;
    box.toggleAttribute('data-more', overOf(box) - box.scrollLeft > 1);
  };
  return {
    name,
    actors,
    box,
    field,
    lives,
    rows,
    keys: false,
  };
}
/** How much wider the picture is than its box. */
const overOf = (box: HTMLElement) => box.scrollWidth - box.clientWidth;

/**
 * Draw a sequence into `el`, which stays the same element from frame to
 * frame: its rows are kept, so the place a reader scrolled to stays too.
 */
export function drawSequence(
  el: HTMLElement,
  p: SequenceItem,
  act?: SequenceActions,
  options: { readonly disabled?: boolean } = {}
) {
  const state = drawn.get(el) ?? build(el);
  drawn.set(el, state);
  const { name, actors, box, field, lives, rows } = state;
  const count = p.actors.length;
  const last = p.messages.length - 1;
  // A mark outside the messages is none. The validator refuses it before this.
  const mark = p.mark !== undefined && Number.isInteger(p.mark) && p.mark >= 0 && p.mark <= last ? p.mark : undefined;
  const move = p.scrub && !options.disabled ? act?.mark : undefined;
  name.textContent = p.label ?? '';
  name.hidden = !p.label;
  el.style.setProperty('--lanes', String(count));
  set(el, 'data-lanes', count);
  set(box, 'aria-label', p.label ?? 'Sequence');
  fill(actors, count, () => document.createElement('li')).forEach((li, i) => {
    li.dir = 'auto';
    say(li, p.actors[i]);
  });
  fill(lives, count, () => document.createElement('span')).forEach((line, i) =>
    line.style.setProperty('--at', String(i))
  );
  fill(rows, last + 1, () =>
    part('li', '', part('span', 'sequence-said'), part('span', 'words', document.createElement('span')), part('span', 'arrow'))
  ).forEach((li, i) => {
    const [from, to, text, kind] = p.messages[i];
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    const note = kind === 'note';
    // A note covers its actors. Over one, it has room on both sides of it.
    const [a, b] = !note ? [low, high] : low < high ? [low, high + 1] : [Math.max(0, low - 0.5), Math.min(count, low + 1.5)];
    li.style.setProperty('--a', String(a));
    li.style.setProperty('--b', String(b));
    set(li, 'data-kind', kind || undefined);
    // Many words between two close lanes take more of the picture, and fewer lines.
    set(li, 'data-long', !note && text.length > 44 && '');
    // An actor sends to itself in a loop beside its line, on the side with more room.
    const way = from < to ? 'right' : from > to ? 'left' : from > (count - 1) / 2 ? 'self-left' : 'self';
    set(li, 'data-way', !note && way);
    set(li, 'data-at', mark !== undefined && (i < mark ? 'past' : i === mark ? 'now' : 'next'));
    set(li, 'aria-current', i === mark && 'step');
    set(li, 'data-press', move && '');
    const [who, words] = Array.from(li.children);
    say(who, between(p, i) + (text ? ': ' : ''));
    (words.firstElementChild as HTMLElement).dir = 'auto';
    say(words.firstElementChild as HTMLElement, text);
    li.onclick = move ? () => move(i) : null;
  });
  let steps = el.querySelector<HTMLElement>(':scope > .sequence-steps');
  if (!p.scrub || mark === undefined) steps?.remove();
  else {
    if (!steps) {
      const status = part('span', 'sequence-step', document.createElement('b'), part('span', 'sequence-said'));
      status.setAttribute('role', 'status');
      steps = part('div', 'sequence-steps', part('button', ''), status, part('button', ''));
      el.append(steps);
    }
    const [back, status, next] = Array.from(steps.children) as [HTMLButtonElement, HTMLElement, HTMLButtonElement];
    for (const [button, text, to] of [[back, 'Previous', mark - 1], [next, 'Next', mark + 1]] as const) {
      button.type = 'button';
      say(button, text);
      // A button at its end stays where it is, so the focus stays on it.
      const open = !!move && to >= 0 && to <= last;
      set(button, 'aria-disabled', !open && 'true');
      button.onclick = open ? () => move(to) : null;
    }
    say(status.children[0], `Step ${mark + 1} of ${last + 1}`);
    say(status.children[1], ': ' + phrase(p, mark));
  }
  state.keys = !!move && mark !== undefined;
  box.onkeydown =
    move && mark !== undefined
      ? (e) => {
          // Sideways keys move a picture that is wider than the column.
          const flat = overOf(box) <= 1;
          const to = ({
            ArrowDown: mark + 1,
            ArrowUp: mark - 1,
            ArrowRight: flat ? mark + 1 : NaN,
            ArrowLeft: flat ? mark - 1 : NaN,
            Home: 0,
            End: last,
          } as Record<string, number>)[e.key];
          if (to === undefined || Number.isNaN(to)) return;
          e.preventDefault();
          if (to >= 0 && to <= last && to !== mark) move(to);
        }
      : null;
  // A tab stop while keys do something there: step through it or move it sideways.
  if (state.keys) set(box, 'tabindex', 0);
  // Bring a message outside the box into it once, sideways only.
  let bring = mark !== undefined && mark !== state.mark;
  fitTogether(box, function* () {
    yield;
    const [over, left, room, wide] = [overOf(box), box.scrollLeft, box.clientWidth, field.clientWidth];
    yield;
    set(box, 'tabindex', (state.keys || over > 1) && 0);
    // There is more of the picture to the right of what the box shows.
    box.toggleAttribute('data-more', over - left > 1);
    if (!bring || mark === undefined || over <= 1) return;
    bring = false;
    const [from, to] = p.messages[mark];
    const [start, end] = [(Math.min(from, to) * wide) / count, ((Math.max(from, to) + 1) * wide) / count];
    if (start < left) box.scrollLeft = start;
    else if (end > left + room) box.scrollLeft = end - room;
  });
  state.mark = mark;
}
