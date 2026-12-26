import type { AnswerUiPart } from '../api.js';

interface Place {
  readonly row: string | undefined;
  readonly part: AnswerUiPart;
}
// The block that has the focus, or had it when it left the page.
let held: ({ readonly host: HTMLElement } & Place) | undefined;

/** Put the focus on the block itself, which is no tab stop. */
export function focusBlock(host: HTMLElement): void {
  host.tabIndex = -1;
  host.addEventListener('blur', () => host.removeAttribute('tabindex'), {
    once: true,
  });
  host.focus({ preventScroll: true });
}

/**
 * Call once for each block, when its element is on the page. A block that is
 * corrected is another block, in the place of one that is gone. If the focus
 * was in the old one it goes to the new one. It is taken from nowhere else.
 */
export function keepFocus(
  host: HTMLElement,
  where: () => Place | undefined
): void {
  host.addEventListener('focusin', () => {
    const at = where();
    held = at && { host, ...at };
  });
  // Some browsers send this for an element that is being removed as well.
  host.addEventListener('focusout', () =>
    queueMicrotask(() => {
      if (
        held?.host === host &&
        host.isConnected &&
        !host.matches(':focus-within')
      )
        held = undefined;
    })
  );
  const at = where();
  if (
    held &&
    at &&
    !held.host.isConnected &&
    held.row === at.row &&
    held.part.index === at.part.index &&
    held.part.epoch < at.part.epoch &&
    document.activeElement === document.body
  )
    focusBlock(host);
}
