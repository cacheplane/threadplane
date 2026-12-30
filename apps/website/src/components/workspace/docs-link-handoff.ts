/** Keep native link activation on the original article during its first handoff. */
export function hasBusyDocsLink(host: HTMLElement): boolean {
  const focused = host.ownerDocument.activeElement?.closest('a[href]');
  return Boolean(
    (focused && host.contains(focused)) || host.querySelector('a[href]:active')
  );
}

/** React can queue events inside an unhydrated Activity. Catch activation
 * before delegation so the pending render cannot remove its target. */
export function watchDocsActivation(host: HTMLElement, hold: () => void) {
  const document = host.ownerDocument;
  const onInput = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || !host.contains(target)) return;
    const choice = target.closest('fieldset[data-docs-choice]');
    if (
      event instanceof KeyboardEvent &&
      event.key !== 'Enter' &&
      event.key !== ' ' &&
      !(choice && event.key.startsWith('Arrow'))
    )
      return;
    const selector =
      event.type === 'focusin'
        ? 'a[href]'
        : 'a[href], summary, button, fieldset[data-docs-choice]';
    if (target.closest(selector)) hold();
  };
  const events = ['focusin', 'pointerdown', 'keydown'] as const;
  for (const event of events) document.addEventListener(event, onInput, true);
  return () => {
    for (const event of events)
      document.removeEventListener(event, onInput, true);
  };
}

export function deferDocsLinkHandoff(
  host: HTMLElement,
  commit: () => void
): () => void {
  const document = host.ownerDocument;
  const window = document.defaultView;
  if (!window) return () => undefined;
  let cancelled = false;
  let timer: number | undefined;
  const releaseEvents = [
    'click',
    'pointerup',
    'pointercancel',
    'keyup',
    'focusout',
  ] as const;
  const cancel = () => {
    cancelled = true;
    window.clearTimeout(timer);
    for (const event of releaseEvents)
      document.removeEventListener(event, schedule, true);
    window.removeEventListener('blur', schedule);
  };
  const schedule = () => {
    window.clearTimeout(timer);
    // Native click, focus and navigation defaults must finish before replacement.
    timer = window.setTimeout(() => {
      if (cancelled) return;
      if (!host.isConnected) {
        cancel();
        return;
      }
      if (hasBusyDocsLink(host)) return;
      cancel();
      commit();
    }, 0);
  };
  for (const event of releaseEvents)
    document.addEventListener(event, schedule, true);
  window.addEventListener('blur', schedule);
  return cancel;
}
