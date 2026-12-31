import { viewChange } from './codes.js';
import { disable, fillSelect, type Part } from './part.js';

const watched = new WeakMap<Element, () => void>();
const pieces = (el: Element) =>
  Array.from(el.children) as [HTMLElement, HTMLElement, HTMLSelectElement];
const radios = (group: Element) =>
  Array.from(group.children) as HTMLButtonElement[];

/**
 * Show the choices side by side where all of them have room on one line, and
 * as a list to open where they do not. Whoever was using one is on the other.
 */
function fit(el: HTMLElement) {
  const [, group, select] = pieces(el);
  const held = el.contains(el.ownerDocument.activeElement);
  const were = select.hidden;
  // Measured as they are side by side. On a line of their own they get all
  // the room there is, with the list still beside them or not.
  group.hidden = !group.firstChild;
  const buttons = radios(group);
  const fits = !group.hidden && group.scrollWidth <= group.clientWidth + 1 &&
    buttons[0].offsetTop === buttons[buttons.length - 1].offsetTop;
  group.hidden = !fits;
  select.hidden = fits;
  if (held && fits !== were) choice.focus?.(el)?.focus({ preventScroll: true });
}
/** Look again when there is more or less room. */
function watch(el: HTMLElement) {
  if (watched.has(el) || typeof ResizeObserver === 'undefined') return;
  let frame: number | undefined;
  const observer = new ResizeObserver(() => {
    // Not in here: what changes its own size is told about it again.
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      if (el.isConnected) return fit(el);
      stop();
    });
  });
  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    observer.disconnect();
    watched.delete(el);
  }
  watched.set(el, stop);
  observer.observe(el);
}

/**
 * One of a few, as buttons side by side that work like radio buttons: one tab
 * stop, and the arrow keys move the choice. A select holds the same choices
 * for when they are many or long.
 */
export const choice: Part = {
  leave: (el) => watched.get(el)?.(),
  make() {
    const el = document.createElement('div');
    el.className = 'choice';
    const caption = document.createElement('span');
    // The controls have the label as their name.
    caption.setAttribute('aria-hidden', 'true');
    const group = document.createElement('div');
    group.setAttribute('role', 'radiogroup');
    const select = document.createElement('select');
    select.hidden = true;
    el.append(caption, group, select);
    return el;
  },
  draw(el, p, { i, press, disabled }) {
    const [caption, group, select] = pieces(el);
    const { label = '', options = [], value = -1 } = p;
    const first = !group.hasAttribute('aria-label');
    const off = disabled || !!p.disabled;
    caption.textContent = label;
    group.setAttribute('aria-label', label);
    select.setAttribute('aria-label', label);
    fillSelect(select, options);
    select.selectedIndex = value;
    select.disabled = off;
    select.onchange = () => press(viewChange(i, select.selectedIndex));
    // More than five are a list, and one alone is no choice.
    const names = options.length > 1 && options.length < 6 ? options : [];
    const shown = radios(group).map((radio) => radio.textContent);
    const same =
      shown.length === names.length && shown.every((text, k) => text === names[k]);
    if (!same)
      group.replaceChildren(
        ...names.map((text) => {
          const radio = document.createElement('button');
          radio.type = 'button';
          radio.setAttribute('role', 'radio');
          radio.textContent = text;
          return radio;
        })
      );
    const all = radios(group);
    const show = (at: number) =>
      all.forEach((radio, k) => {
        radio.setAttribute('aria-checked', String(k === at));
        // With none chosen the first one is the way in.
        radio.tabIndex = k === Math.max(0, at) ? 0 : -1;
      });
    show(value);
    const choose = (k: number) => {
      const radio = all[k];
      if (radio.disabled || radio.hasAttribute('aria-disabled')) return;
      radio.focus({ preventScroll: true });
      if (radio.getAttribute('aria-checked') === 'true') return;
      // At once, as a select does. The next frame says what the answer made of it.
      show(k);
      press(viewChange(i, k));
    };
    all.forEach((radio, k) => {
      disable(radio, off);
      radio.onclick = () => choose(k);
    });
    group.onkeydown = (e) => {
      const at = all.indexOf(e.target as HTMLButtonElement);
      if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
      const to =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
          ? all.length - 1
          : step
          ? (at + step + all.length) % all.length
          : -1;
      if (to < 0) return;
      e.preventDefault();
      choose(to);
    };
    watch(el);
    // Only other choices need other room. To measure makes the page lay itself out.
    if (first || !same) fit(el);
  },
  focus(el) {
    const [, group, select] = pieces(el);
    return select.hidden ? group.querySelector<HTMLElement>('[tabindex="0"]') : select;
  },
};
