export interface DistributionItem {
  label: string;
  kind: 'histogram' | 'box';
  samples: number[];
  binWidth?: number;
  binStart?: number;
}

// The frame validator bounds inputs to six decimal places. Bin edges and the
// comparisons to both fences stay in millionths until we write their labels.
const units = (n: number) => Math.round(n * 1e6);
function write(n: number) {
  // Fences can land on a quarter of a millionth. Split before scaling to
  // preserve the last digits even at the largest supported magnitudes.
  const whole = Math.floor(Math.abs(n) / 1e6);
  const fraction = (Math.abs(n) % 1e6) * 100;
  const tail = fraction ? '.' + String(fraction).padStart(8, '0').replace(/0+$/, '') : '';
  return (n < 0 ? '−' : '') + whole + tail;
}

export function histogram(p: DistributionItem) {
  const samples = p.samples.map(units);
  const start = p.binStart === undefined ? Math.min(...samples) : units(p.binStart);
  const span = Math.max(...samples) - start;
  // A round width at or above a tenth of the span. The final edge, if
  // occupied, starts a new bin just like every other edge.
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(span || 1)) - 1);
  const width = p.binWidth !== undefined ? units(p.binWidth)
    : span === 0 ? units(1) : Math.ceil(span / (10 * scale)) * scale;
  const count = Math.floor(span / width) + 1;
  if (count < 1 || count > 24 || !Number.isInteger(count)) throw Error('distribution: expected 1 to 24 bins');
  const bins = Array.from({ length: count }, (_, i) => ({
    low: write(start + i * width), high: write(start + (i + 1) * width), count: 0,
  }));
  for (const value of samples) bins[Math.floor((value - start) / width)].count++;
  return bins;
}

function median(sorted: number[]) {
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

export function box(p: DistributionItem) {
  const data = p.samples.map(units).sort((a, b) => a - b);
  const half = Math.floor(data.length / 2);
  const middle = median(data);
  const q1 = half ? median(data.slice(0, half)) : middle;
  const q3 = half ? median(data.slice(-half)) : middle;
  const iqr = q3 - q1;
  const lower = q1 - 1.5 * iqr;
  const upper = q3 + 1.5 * iqr;
  const inside = data.filter((x) => x >= lower && x <= upper);
  const outliers = data.filter((x) => x < lower || x > upper);
  const lo = inside[0], hi = inside[inside.length - 1];
  const stats = ['Q1 ' + write(q1), 'Median ' + write(middle), 'Q3 ' + write(q3)];
  const details = [
    'Whiskers ' + write(lo) + ' to ' + write(hi),
    'IQR ' + write(iqr),
    'Fences ' + write(lower) + ' to ' + write(upper),
    'Outliers ' + (outliers.length ? outliers.map(write).join(', ') : 'none'),
  ];
  return { min: data[0], max: data[data.length - 1], lo, hi, q1, middle, q3, outliers, stats, details };
}

function summary(p: DistributionItem) {
  const count = p.samples.length;
  const total = count === 1 ? '1 observation' : count + ' observations';
  if (p.kind === 'histogram') {
    const bins = histogram(p);
    const words = bins.map(({ low, high, count }) => low + ' to under ' + high + ', count ' + count);
    return { bins, total, description: [p.label, 'Histogram · ' + total, ...words].join('\n') };
  }
  const plot = box(p);
  const description = [p.label, 'Box plot · ' + total, ...plot.stats, ...plot.details].join('\n');
  return { plot, total, description };
}

export function describeDistribution(p: DistributionItem) {
  return summary(p).description;
}

function span(name: string, text = '') {
  const el = document.createElement('span');
  el.className = 'dist-' + name;
  el.textContent = text;
  return el;
}

// Horizontal bars leave space for both endpoints of every bin on small
// screens. Equal-height grid rows keep adjacent bars touching even at zero.
function drawBins(bins: ReturnType<typeof histogram>) {
  const grid = span('bins');
  grid.dir = 'ltr';
  grid.append(span('axis', 'Range'), span('axis', 'Count'));
  const most = Math.max(...bins.map((bin) => bin.count));
  for (const { low, high, count } of bins) {
    const bar = span('bar');
    bar.style.width = (100 * count) / most + '%';
    grid.append(span('range', low + ' ≤ x < ' + high), bar, span('count', String(count)));
  }
  return grid;
}

function drawBox(p: ReturnType<typeof box>) {
  const page = span('box');
  page.dir = 'ltr';
  const track = span('track');
  const at = (x: number) => p.max === p.min ? 50 : 100 * (x - p.min) / (p.max - p.min);
  const mark = (name: string, a: number, b?: number) => {
    const el = span(name);
    el.style.left = at(a) + '%';
    if (b !== undefined) el.style.width = at(b) - at(a) + '%';
    track.append(el);
    return el;
  };
  mark('whiskers', p.lo, p.hi);
  mark('quartiles', p.q1, p.q3);
  mark('median', p.middle);

  // Keep nearby points at their exact x, stacking dots in separate rows.
  const ends: number[] = [];
  for (const x of p.outliers) {
    const pos = at(x);
    const free = ends.findIndex((end) => pos - end >= 6);
    const row = free < 0 ? ends.length : free;
    ends[row] = pos;
    const offset = Math.ceil(row / 2) * 10;
    mark('outlier', x).style.top = 'calc(50% ' + (row % 2 ? '- ' : '+ ') + offset + 'px)';
  }
  track.style.height = Math.max(48, (ends.length + 1) * 10) + 'px';
  const ticks = span('ends');
  ticks.append(span('min', write(p.min)));
  if (p.min !== p.max) ticks.append(span('max', write(p.max)));
  const stats = span('stats');
  stats.append(...p.stats.map((text) => span('stat', text)));
  const details = span('details');
  details.append(...p.details.map((text) => span('detail', text)));
  page.append(track, ticks, stats, details);
  return page;
}

/** The same computed bins and quartiles feed the drawing and its accessible name. */
export function drawDistribution(el: HTMLElement, p: DistributionItem) {
  const data = summary(p);
  el.classList.add('distribution');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', data.description);
  const title = span('title', p.label);
  title.dir = 'auto';
  const head = span('head');
  head.append(title, span('total', data.total));
  el.replaceChildren(head, data.bins ? drawBins(data.bins) : drawBox(data.plot));
}
