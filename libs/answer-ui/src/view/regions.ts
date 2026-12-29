import { fillRange } from './range-fill.js';
import type { AnswerUiSources } from '../api.js';
import { element, evidencePart, status } from './evidence.js';

function imageSource(sources: AnswerUiSources | undefined, key?: string) {
  const source = key && sources?.get(key);
  if (!source || source.kind !== 'image' || !source.alt.trim()) return undefined;
  const { blob, width, height, scale, scrollX, scrollY } = source;
  if (
    !source.viewport?.every((n) => Number.isFinite(n) && n > 0) ||
    source.viewport.length !== 2 ||
    !source.crop?.every(Number.isFinite) ||
    source.crop.length !== 2
  )
    return undefined;
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type) ||
    !blob.size ||
    blob.size > 16000000 ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > 16000000 ||
    ![scale, scrollX, scrollY].every(Number.isFinite) ||
    scale <= 0
  )
    return undefined;
  return source;
}

export const regionsPart = evidencePart((el, p, sources) => {
  if (typeof p.before !== 'string' || Array.isArray(p.after)) return undefined;
  const a = imageSource(sources, p.before),
    b = imageSource(sources, p.after);
  const boxes = p.boxes ?? [];
  if (
    !a ||
    (p.after && !b) ||
    !boxes.length ||
    !globalThis.URL?.createObjectURL
  )
    return undefined;
  const compatible =
    b &&
    a.width === b.width &&
    a.height === b.height &&
    a.viewport.every((value, i) => value === b.viewport[i]) &&
    a.crop.every((value, i) => value === b.crop[i]) &&
    a.scale === b.scale &&
    a.scrollX === b.scrollX &&
    a.scrollY === b.scrollY;
  const frames = element('div');
  frames.className = compatible ? 'captures overlay' : 'captures';
  const note = status();
  const urls: string[] = [],
    markers: HTMLElement[] = [];
  function dispose() {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  }
  const images: HTMLImageElement[] = [];
  const failed = () => {
    if (!urls.length) return;
    dispose();
    frames.replaceChildren();
    el.replaceChildren(status('Image unavailable or dimensions changed.'));
  };
  for (const image of b ? [a, b] : [a]) {
    const panel = element('div');
    const img = element('img');
    const marker = element('span');
    const url = URL.createObjectURL(image.blob);
    urls.push(url);
    img.onerror = failed;
    img.onload = () => {
      if (
        img.naturalWidth !== image.width ||
        img.naturalHeight !== image.height
      )
        failed();
    };
    img.src = url;
    img.alt = image.alt;
    img.width = image.width;
    img.height = image.height;
    images.push(img);
    markers.push(marker);
    if (b && !compatible)
      frames.append(
        element('strong', images.length === 1 ? 'Before' : 'After')
      );
    panel.append(img, marker);
    frames.append(panel);
  }
  el.append(frames, note);
  let current = 0;
  function select() {
    const [label, x, y, w, h] = boxes[current];
    note.textContent =
      current +
      1 +
      ' / ' +
      boxes.length +
      ' · ' +
      label +
      ' · ' +
      x +
      '%, ' +
      y +
      '%' +
      (b && !compatible ? ' in Before. Capture geometry differs.' : '');
    for (const [index, marker] of markers.entries()) {
      marker.hidden = index === 1;
      Object.assign(marker.style, {
        left: x + '%',
        top: y + '%',
        width: w + '%',
        height: h + '%',
      });
    }
  }
  if (boxes.length > 1) {
    const next = element('button', 'Next change');
    next.onclick = () => {
      current = (current + 1) % boxes.length;
      select();
    };
    el.append(next);
  }
  if (compatible) {
    const slider = element('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = '50';
    slider.setAttribute('aria-label', 'Show after image');
    const update = () => {
      fillRange(slider);
      images[1].style.clipPath =
        'inset(0 ' + (100 - slider.valueAsNumber) + '% 0 0)';
      slider.setAttribute('aria-valuetext', slider.value + '% after');
    };
    slider.oninput = update;
    update();
    const range = element('label', 'Before');
    range.className = 'comparison';
    range.append(slider, element('span', 'After'));
    el.append(range);
  }
  select();
  return { dispose };
});
