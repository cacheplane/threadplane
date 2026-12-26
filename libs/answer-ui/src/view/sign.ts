import { signs } from './note.js';

const svg = 'http://www.w3.org/2000/svg';

/** What a tone is called where no role says it: Good, Warning, Problem or Info. */
export const toneName = (tone: string) =>
  (Object.hasOwn(signs, tone) && signs[tone][1]) || 'Info';

/**
 * The sign of a tone before the words that have its color, so that the color
 * is not all that says it. Assistive technology reads its name.
 */
export function toneSign(tone: string): SVGSVGElement {
  const sign = document.createElementNS(svg, 'svg');
  sign.setAttribute('class', 'sign');
  sign.setAttribute('viewBox', '0 0 16 16');
  sign.setAttribute('role', 'img');
  sign.setAttribute('aria-label', toneName(tone));
  const shape = document.createElementNS(svg, 'path');
  shape.setAttribute('d', (Object.hasOwn(signs, tone) ? signs[tone] : signs.info)[0]);
  sign.append(shape);
  return sign;
}

/**
 * Put words in an element, after the sign of their tone if they have one.
 * The element is marked with the tone, which gives it its color. The words
 * can go in something inside of it, such as a button.
 */
export function sayToned(
  el: Element,
  text: string,
  tone?: string,
  inside: Element = el
) {
  const was = el.getAttribute('data-tone') ?? undefined;
  if (was === tone && inside.textContent === text) return;
  if (tone) el.setAttribute('data-tone', tone);
  else el.removeAttribute('data-tone');
  inside.replaceChildren(
    ...(tone ? [toneSign(tone)] : []),
    ...(text ? [text] : [])
  );
}
