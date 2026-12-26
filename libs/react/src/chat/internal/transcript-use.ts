/**
 * Knows whether the person is using something in a transcript, so a streaming
 * reply does not scroll it away from them: a press anywhere in it, the control
 * last pressed or focused until they turn to something else, or text selected
 * there. A control is anything the Tab key reaches. The Angular chat has the
 * same file.
 */
export function trackTranscriptUse(transcript: HTMLElement) {
  const listeners = new AbortController();
  const page = transcript.ownerDocument;
  let pressed = false;
  let text = false;
  let scrolls = false;
  let keyboard: Element | null = null;
  let control: HTMLElement | null = null;
  const end = () => {
    pressed = text = false;
    control = null;
  };
  const listen = (type: string, listener: (event: Event) => void) =>
    page.addEventListener(type, listener, {
      capture: true,
      passive: true,
      signal: listeners.signal,
    });
  const turn = ({ type, target }: Event) => {
    const inside = transcript.contains(target as Node);
    // Text fields always match; buttons and sliders only from the keyboard.
    keyboard =
      type === 'focusin' &&
      inside &&
      (target as Element).matches(':focus-visible')
        ? (target as Element)
        : null;
    // Safari gives the focus of a pressed button to what is around it.
    if (type === 'focusin' && pressed && inside) return;
    scrolls = false;
    control = target as HTMLElement | null;
    // The transcript itself takes focus too, and is no control.
    while (control && (control === transcript || !(control.tabIndex >= 0)))
      control = control.parentElement;
    text &&= inside;
    // A press on the transcript itself is on its scrollbar.
    if (type !== 'focusin') text = pressed = inside && target !== transcript;
  };
  listen('pointerdown', turn);
  listen('focusin', turn);
  listen('pointerup', () => {
    pressed = false;
  });
  listen('pointercancel', () => {
    // The press became a touch scroll or, held long, a selection.
    pressed = false;
    control = null;
    scrolls = true;
  });
  // Under a press, a wheel event is the end of a flick that began before it.
  listen('wheel', (event) => {
    scrolls =
      !pressed &&
      (event as WheelEvent).deltaY > 0 &&
      transcript.contains(event.target as Node);
  });
  listen('keydown', (event) => {
    // PageDown, ArrowDown or End. A slider, say, has its own use for them.
    if (
      /Down|End/.test((event as KeyboardEvent).key) &&
      (event.target === transcript ||
        (event.target as Partial<Element>).matches?.('a,button'))
    )
      scrolls = true;
  });
  return {
    active: () =>
      pressed ||
      // Not a control that has left the transcript since.
      transcript.contains(control) ||
      (text && !page.getSelection()?.isCollapsed),
    /**
     * The transcript is at its end. That ends the use only when the person
     * scrolled there: the browser also scrolls, to show what got focus and to
     * keep the reader's place when content above it grows.
     */
    atEnd: () => {
      if (scrolls) end();
    },
    /**
     * A run starts. The button or link that may have started it has done its
     * work. A press, a field, a slider and selected text stay in use.
     */
    runStarts: () => {
      if (!pressed && control?.matches('a,button')) end();
    },
    /** What had keyboard focus here is gone, and the focus with it. */
    left: () => !!keyboard && !keyboard.isConnected,
    /** The person asked for the latest content, so nothing holds it back. */
    end,
    stop: () => listeners.abort(),
  };
}
