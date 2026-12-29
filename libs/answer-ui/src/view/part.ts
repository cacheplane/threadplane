import type { AnswerUiSources, InputValue, ViewItem } from '../api.js';

/**
 * A tag with a file of its own: `<tag>.ts` draws it and `<tag>-styles.ts` is
 * its look. `items.ts` and `styles.ts` each name it once.
 */
export interface Part {
  /** A new element for the tag, with all that it always holds. */
  make(): HTMLElement;
  /** Show an item in an element that `make` made, for the first time or again. */
  draw(el: HTMLElement, p: ViewItem, to: Drawing): void;
  /** Where its children go, if not in the element itself. */
  inside?(el: HTMLElement): Element;
  /** What takes the focus in it, if anything does. */
  focus?(el: HTMLElement): HTMLElement | null;
  /** Its element leaves the page: end what it has running, such as a clock. */
  leave?(el: HTMLElement): void;
}
export interface Drawing {
  readonly sources?: AnswerUiSources;
  /** The place of the item in its view. */
  readonly i: number;
  /** See `renderItems`. */
  readonly press: (action: InputValue) => unknown;
  /** The block shows its last values and sends nothing. */
  readonly disabled: boolean;
  /** The item the element showed before. */
  readonly was?: ViewItem;
}

/** The one place an item points out. A listing points out several lines under the same name. */
export const markOf = (p: ViewItem) =>
  typeof p.mark === 'number' ? p.mark : undefined;
/** The rows of a table that are pointed out. A meter has named places under the same name. */
export const rowMarks = (p: ViewItem): number[] =>
  p.tag === 'table' && p.marks ? (p.marks as number[]) : [];
/** The rows of a table or of facts, which are words. `cells` has its rows of cells under the same name. */
export const rowsOf = (p: ViewItem): string[][] =>
  p.tag === 'cells' ? [] : ((p.rows ?? []) as string[][]);
/** The angle a sector or an arc begins at. A runway says where its distances count from under the same name. */
export const startOf = (p: ViewItem) =>
  typeof p.from === 'number' ? p.from : 0;

/** A plain empty card shows its label. A swatch or a button keeps it as a name. */
export function emptyBoxLabel(items: readonly ViewItem[], at: number) {
  const p = items[at];
  if (p.tag !== 'box' || p.press || p.fill !== undefined || items[at + 1]?.depth > p.depth)
    return undefined;
  return p.label;
}

/**
 * A button in use that is switched off stays where the person is, and does
 * nothing. A browser would send the focus back to the top of the page.
 */
export function disable(button: HTMLButtonElement, off: boolean) {
  const used = off && button.ownerDocument.activeElement === button;
  button.disabled = off && !used;
  button.onblur = used ? () => disable(button, true) : null;
  if (used) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
}

/** Replace a select's options only when they changed, so an open list stays open. */
export function fillSelect(
  select: HTMLSelectElement,
  names: readonly string[]
) {
  // Array.from, so a host without DOM iterables still compiles this.
  const shown = Array.from(select.options, (option) => option.text);
  if (
    shown.length === names.length &&
    shown.every((text, i) => text === names[i])
  )
    return;
  select.replaceChildren(
    ...names.map((text) => {
      const option = document.createElement('option');
      option.textContent = text;
      return option;
    })
  );
}
