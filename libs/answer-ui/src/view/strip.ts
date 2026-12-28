export interface StripItem {
  label?: string;
  fractions: [name: string, numerator: number, denominator: number][];
}

const nameOf = ([name, n, d]: StripItem['fractions'][number]) =>
  (name ? name + ' · ' : '') + n + '/' + d;
export function describeStrip(p: StripItem) {
  return [p.label, ...p.fractions.map(nameOf)].filter(Boolean).join('\n');
}

/** Equal wholes across all rows, including the unused space after a sum. */
export function drawStrip(el: HTMLElement, p: StripItem) {
  const compact = p.fractions.length > 6;
  el.classList.add('fraction-strip');
  el.classList.toggle('strip-compact', compact);
  const wholes = Math.max(1, ...p.fractions.map(([, n, d]) => Math.ceil(n / d)));
  el.replaceChildren();
  if (p.label) {
    const heading = document.createElement('strong');
    heading.textContent = p.label;
    el.append(heading);
  }
  for (const row of p.fractions) {
    const [, n, d] = row;
    const title = document.createElement('span');
    title.textContent = nameOf(row);
    const track = document.createElement('span');
    track.className = 'strip-track';
    track.dir = 'ltr';
    track.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < wholes; i++) {
      const whole = document.createElement('span');
      whole.className = 'strip-whole';
      // One fill per whole. Beyond hundredths, retain the exact label
      // and omit dividing lines that would crowd into subpixels.
      if (compact || d > 24) {
        whole.classList.add('strip-dense');
        if (d <= 100) {
          whole.classList.add('strip-ruled');
          whole.style.setProperty('--piece', 100 / d + '%');
        }
        whole.style.setProperty('--share', Math.max(0, Math.min(1, n / d - i)) * 100 + '%');
        track.append(whole);
        continue;
      }
      for (let j = 0; j < d; j++) {
        const piece = document.createElement('span');
        if (i * d + j < n) piece.className = 'strip-filled';
        whole.append(piece);
      }
      track.append(whole);
    }
    el.append(title, track);
  }
}
