import { rowsOf, type Part } from './part.js';

/** Names and their values, as a list of definitions under its label. */
export const facts: Part = {
  make() {
    const el = document.createElement('div');
    const caption = document.createElement('p');
    // The group has the label as its name.
    caption.setAttribute('aria-hidden', 'true');
    el.append(caption, document.createElement('dl'));
    return el;
  },
  draw(el, p) {
    const [caption, list] = Array.from(el.children) as HTMLElement[];
    caption.textContent = p.label ?? '';
    caption.hidden = !p.label;
    for (const [key, value] of [
      ['role', p.label && 'group'],
      ['aria-label', p.label],
    ] as const)
      if (value) el.setAttribute(key, value);
      else el.removeAttribute(key);
    list.replaceChildren(
      ...rowsOf(p).flatMap(([name, value]) => {
        const term = document.createElement('dt');
        term.textContent = name;
        const said = document.createElement('dd');
        said.textContent = value;
        return [term, said];
      })
    );
  },
};
