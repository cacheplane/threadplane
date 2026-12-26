/** An ordered list of steps: a procedure, a checklist or a walk through an algorithm. */
export interface StepsItem {
  /** Names the list. */
  readonly label?: string;
  /** Each step, and a second line for it, which is empty when it has none. */
  readonly items: readonly (readonly [text: string, detail: string])[];
  /** The position of the current step. */
  readonly mark?: number;
  /** The reader can make another step the current one. */
  readonly scrub?: boolean;
  /** Which steps are done, one for each step. */
  readonly done?: readonly boolean[];
  /** The reader can tick steps. */
  readonly change?: boolean;
}
/** What the reader can do with the steps. */
export interface StepsAct {
  /** Make the step at this position the current one. */
  mark?(at: number): void;
  /** Tick the step at this position, or clear it. */
  change?(at: number, on: boolean): void;
}

type Kind = 'read' | 'press' | 'check';
/** A box to tick wins: one row holds one control. */
const kindOf = (p: StepsItem): Kind =>
  p.change && p.done ? 'check' : p.scrub && p.mark !== undefined ? 'press' : 'read';
/** Without a list of its own, what is before the current step is done. */
const doneAt = (p: StepsItem, i: number) =>
  p.done ? !!p.done[i] : p.mark !== undefined && i < p.mark;
const count = (p: StepsItem) =>
  `${p.items.filter((_, i) => doneAt(p, i)).length} of ${p.items.length} done`;

/** The steps in plain words, one on a line. */
export function describeSteps(p: StepsItem): string {
  const lines = p.items.map(([text, detail], i) => {
    const state = [doneAt(p, i) ? 'done' : '', i === p.mark ? 'current' : '']
      .filter(Boolean)
      .join(', ');
    return `${i + 1}. ${text}${detail ? ' — ' + detail : ''}${state ? ` (${state})` : ''}`;
  });
  const steps = p.items.length === 1 ? '1 step' : p.items.length + ' steps';
  const tally = p.done ? `, ${count(p)}` : '';
  return [`${p.label ? p.label + ': ' : ''}${steps}${tally}`, ...lines].join('\n');
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
/** Write words only when they changed, so a selection in them stays. */
function say(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
const tags = { read: 'div', press: 'button', check: 'label' } as const;
/** A check the host draws, as text and never as an emoji. */
const check = '\u2713\ufe0e';

/**
 * A button in use that is switched off stays where the person is, and does
 * nothing. A browser would send the focus back to the top of the page.
 */
function disable(button: HTMLButtonElement, off: boolean) {
  const used = off && button.ownerDocument.activeElement === button;
  button.disabled = off && !used;
  button.onblur = used ? () => disable(button, true) : null;
  if (used) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
}

/** One row: what marks it, then its words. All of it is the control. */
function row(kind: Kind) {
  const step = element(tags[kind], 'step');
  step.setAttribute('data-kind', kind);
  if (step instanceof HTMLButtonElement) step.type = 'button';
  const words = element('span', 'step-words');
  words.append(
    element('span', 'step-text'),
    element('span', 'step-detail'),
    element('span', 'step-said')
  );
  const mark = kind === 'check' ? element('input', '') : element('span', 'step-mark');
  if (mark instanceof HTMLInputElement) mark.type = 'checkbox';
  // The list counts for a screen reader. The number is for the eye.
  else mark.setAttribute('aria-hidden', 'true');
  step.append(mark, words);
  return step;
}

/** Up and down the controls of a list, as in a menu. Tab still passes each. */
function travel(list: HTMLElement, e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const stops = Array.from(
    list.querySelectorAll<HTMLElement>('button.step, .step > input')
  );
  const at = stops.indexOf(e.target as HTMLElement);
  const to =
    e.key === 'ArrowDown' || e.key === 'ArrowRight'
      ? at + 1
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
      ? at - 1
      : e.key === 'Home'
      ? 0
      : e.key === 'End'
      ? stops.length - 1
      : -1;
  if (at < 0 || to < 0 || to >= stops.length) return;
  e.preventDefault();
  stops[to].focus();
}

/**
 * Draw the steps into an element the caller made, and again on every frame.
 * Rows stay the same elements, so the focus stays on a step that is in use.
 */
export function drawSteps(
  el: HTMLElement,
  p: StepsItem,
  act: StepsAct = {},
  options: { readonly disabled?: boolean } = {}
): void {
  const off = !!options.disabled;
  const kind = kindOf(p);
  let list = el.querySelector<HTMLOListElement>(':scope > ol');
  if (!list) {
    const caption = element('div', 'steps-label');
    // The list has the name. Said twice it is noise.
    caption.setAttribute('aria-hidden', 'true');
    list = element('ol', 'steps-list');
    // Safari forgets that a list without markers is one.
    list.setAttribute('role', 'list');
    const tally = element('p', 'steps-count');
    tally.setAttribute('role', 'status');
    el.replaceChildren(caption, list, tally);
  }
  const [caption, , tally] = Array.from(el.children) as HTMLElement[];
  const steps = list;
  say(caption, p.label ?? '');
  caption.hidden = !p.label;
  if (p.label) steps.setAttribute('aria-label', p.label);
  else steps.removeAttribute('aria-label');
  say(tally, p.done ? count(p) : '');
  tally.hidden = !p.done;
  steps.onkeydown = (e) => travel(steps, e);
  while (steps.children.length > p.items.length) steps.lastElementChild?.remove();
  p.items.forEach(([text, detail], i) => {
    const li = steps.children[i] ?? steps.appendChild(document.createElement('li'));
    let step = li.firstElementChild as HTMLElement | null;
    if (step?.getAttribute('data-kind') !== kind) {
      step = row(kind);
      li.replaceChildren(step);
    }
    const [mark, words] = Array.from(step.children) as HTMLElement[];
    const [line, more, said] = Array.from(words.children) as HTMLElement[];
    const done = doneAt(p, i);
    const current = i === p.mark;
    li.toggleAttribute('data-done', done);
    li.toggleAttribute('data-current', current);
    // A button says it where the focus is. The others say it on the item.
    const [here, other] = kind === 'press' ? [step, li] : [li, step];
    if (current) here.setAttribute('aria-current', 'step');
    else here.removeAttribute('aria-current');
    other.removeAttribute('aria-current');
    say(line, text);
    say(more, detail);
    more.hidden = !detail;
    // A box that is ticked says so itself.
    say(said, done && kind !== 'check' ? ', done' : '');
    if (mark instanceof HTMLInputElement) {
      const box = mark;
      box.checked = done;
      box.disabled = off;
      box.onchange = () => act.change?.(i, box.checked);
    } else say(mark, done ? check : String(i + 1));
    if (step instanceof HTMLButtonElement) {
      const button = step;
      disable(button, off);
      button.onclick = () => {
        if (!button.hasAttribute('aria-disabled')) act.mark?.(i);
      };
    }
  });
}
