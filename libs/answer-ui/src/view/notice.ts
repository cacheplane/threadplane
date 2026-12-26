import type { InputRejection } from '../api.js';

/** How long a text stays: long enough to notice it, then to read or hear it. */
const time = (text: string) => 3000 + 60 * text.length;
/** A drag crosses good and bad values. Wait this long before believing it. */
const settling = 250;
/** Speak once the person stops, not for every step on the way. */
const pause = 600;
/** It sits on the edge of its control, so it covers little of the next one. */
const overlap = 8;
/** But off a bar or a shape, which has no edge to spare and a finger on it. */
const gap = 20;

// What the page shows of an element: what its clipping ancestors leave of the
// window, which is also what a body that scrolls clips to.
function visible(el: HTMLElement) {
  const { body, defaultView: view } = el.ownerDocument;
  let top = 0;
  let bottom = view?.innerHeight ?? 0;
  let up = el.parentElement;
  for (; up && view && up !== body; up = up.parentElement) {
    if (view.getComputedStyle(up).overflowY === 'visible') continue;
    const box = up.getBoundingClientRect();
    top = Math.max(top, box.top);
    bottom = Math.min(bottom, box.bottom);
  }
  return { top, bottom };
}

/**
 * One short text at a time beside the control it is about. It floats, so
 * nothing on the page moves, and takes no clicks. Screen readers get the text
 * from a status region of its own: the visible one changes at every step of a
 * drag, the spoken one does not.
 */
export function createNotice(host: HTMLElement) {
  const page = host.ownerDocument;
  const make = (name: string) => {
    const el = page.createElement('div');
    el.className = name;
    return el;
  };
  let bubble: HTMLElement | undefined;
  let region: HTMLElement | undefined;
  let anchor: Element | undefined;
  // Where the pointer was last, down the window.
  let pointer = -Infinity;
  let shown = false;
  // What was shown since the person last began something. A text is still to
  // be said. Without one it has been, and more of the same is no news.
  let news: { anchor: Element; code: InputRejection['code']; text?: string }[] =
    [];
  // The pointer is down. All it does until it is up again is one thing.
  let held = false;
  let hiding: ReturnType<typeof setTimeout> | undefined;
  let saying: ReturnType<typeof setTimeout> | undefined;
  let clearing: ReturnType<typeof setTimeout> | undefined;
  let watch: ResizeObserver | undefined;
  // What the person's last action changed, read when it is time to say it.
  let results: (() => string) | undefined;

  function place() {
    if (!bubble || !anchor) return;
    const outer = host.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    bubble.style.left = '0';
    const { width, height } = bubble.getBoundingClientRect();
    const seen = visible(host);
    const room = anchor.closest('svg,figure') ? gap : -overlap;
    const under = (y: number) => y + room;
    const over = (y: number) => y - room - height;
    // Below it reads as part of the control. Elsewhere only to stay in sight,
    // while the answer is, and never over what the person holds. A slider has
    // its own name and value above it, which the text repeats, and often a
    // result right below it.
    const track = anchor.matches('label')
      ? anchor.querySelector("input[type='range']")?.getBoundingClientRect()
      : undefined;
    // Of all of a drawing, chart or answer, only the place of the pointer is in use.
    const [from, to] = anchor.matches('svg,figure,.tp-answer-ui-view')
      ? [pointer, pointer]
      : [track?.top ?? at.top, at.bottom];
    const spots = [under(at.bottom), over(at.top)];
    if (track) spots.unshift(over(track.top));
    const top =
      spots
        .map((y) => Math.max(seen.top, Math.min(y, seen.bottom - height)))
        .find(
          (y) =>
            outer.bottom > seen.top &&
            outer.top < seen.bottom &&
            (y >= under(to) || y <= over(from))
        ) ?? under(at.bottom);
    const left = Math.min(at.left - outer.left, outer.width - width);
    bubble.style.left = Math.max(0, left) + 'px';
    bubble.style.top = top - outer.top + 'px';
  }
  function hide() {
    clearTimeout(hiding);
    if (!shown) return;
    shown = false;
    watch?.disconnect();
    bubble?.removeAttribute('data-shown');
    // Leave time to fade. A hidden box could still stretch a scroll area.
    hiding = setTimeout(() => bubble?.remove(), 200);
    if (held) return;
    say();
    news = [];
  }
  function say() {
    clearTimeout(saying);
    const text = [...news.flatMap((n) => n.text ?? []), results?.() ?? '']
      .filter(Boolean)
      .join(' ');
    results = undefined;
    for (const n of news) n.text = undefined;
    if (!text || !region) return;
    // The same words again are only heard as a different text.
    region.textContent = region.textContent === text ? text + '\u00a0' : text;
    // Emptying the region early would cut off a screen reader.
    clearing = setTimeout(() => {
      region?.remove();
      region = undefined;
    }, time(text));
  }
  function speakSoon() {
    if (!region) {
      region = make('tp-answer-ui__said');
      region.setAttribute('role', 'status');
      host.append(region);
    }
    clearTimeout(clearing);
    clearTimeout(saying);
    saying = setTimeout(say, pause);
  }
  /** The person begins something new, and hears of it if it is undone. */
  function begin() {
    if (!held) news = news.filter((n) => n.text);
  }
  /** Something else is in use now, and may be under the text. */
  const leave = (e: Event) => {
    if (!anchor?.contains(e.target as Node)) hide();
  };
  const move = (e: PointerEvent) => (pointer = e.clientY);
  const press = (e: PointerEvent) => {
    held = false;
    move(e);
    leave(e);
    begin();
    held = true;
    // Not while capturing: the last edit of a drag is sent on the way up.
    page.addEventListener('pointerup', lift);
    page.addEventListener('pointercancel', lift);
  };
  const lift = () => {
    held = false;
    page.removeEventListener('pointerup', lift);
    page.removeEventListener('pointercancel', lift);
  };
  host.addEventListener('pointerdown', press, true);
  host.addEventListener('pointermove', move, true);
  host.addEventListener('focusin', leave);
  return {
    begin,
    show(text: string, beside: Element, code: InputRejection['code']) {
      bubble ??= make('tp-answer-ui__notice');
      bubble.setAttribute('aria-hidden', 'true');
      clearTimeout(hiding);
      anchor = beside;
      bubble.textContent = text;
      if (!bubble.isConnected) host.append(bubble);
      place();
      if (!shown) {
        shown = true;
        // From its place, not from where it was last.
        void bubble.offsetWidth;
        bubble.setAttribute('data-shown', '');
        if (typeof ResizeObserver !== 'undefined') {
          watch ??= new ResizeObserver(place);
          watch.observe(host);
        }
      }
      hiding = setTimeout(hide, time(text));
      let entry = news.find((n) => n.anchor === beside && n.code === code);
      if (!entry) news.push((entry = { anchor: beside, code, text }));
      if (!entry.text) return;
      entry.text = text;
      speakSoon();
    },
    /** Results are still to be said. */
    get waiting() {
      return !!results;
    },
    /** Say what changed, once the person stops. */
    results(read: () => string) {
      results = read;
      speakSoon();
    },
    /** A change went through. */
    accepted() {
      if (!shown) return;
      clearTimeout(hiding);
      hiding = setTimeout(hide, settling);
    },
    /** The page was drawn again. */
    follow() {
      if (!shown) return;
      if (anchor?.isConnected) place();
      else hide();
    },
    destroy() {
      for (const timer of [hiding, saying, clearing]) clearTimeout(timer);
      host.removeEventListener('pointerdown', press, true);
      host.removeEventListener('pointermove', move, true);
      host.removeEventListener('focusin', leave);
      lift();
      watch?.disconnect();
      bubble?.remove();
      region?.remove();
      shown = false;
    },
  };
}
