/**
 * Do the words of an answer and the example beside them say the same? Takes
 * the figures the words present as results and looks for each one in the
 * example's first frame. Nothing here knows a question or its answer.
 */
import { describePart, partLines } from '../src/view/parts';
import { timeText } from '../src/view/text';
import { readReply } from './reply';

/** The part of a frame this reads: view items, or one early control. */
/* eslint-disable @typescript-eslint/no-explicit-any -- frames of either engine */
type Item = any;

export interface Figure {
  /** As written. */
  readonly text: string;
  readonly value: number;
  /** "$", "€", "%", a unit in the singular, or nothing. */
  readonly kind: string;
  /** What one step in the last digit given is worth. */
  readonly place: number;
  /** Written as "about", "nearly" and the like. */
  readonly loose: boolean;
  /** The sentence or row it stands in. */
  readonly context: string;
  /** Where in the sentence it stands. */
  readonly at: number;
}
export interface Shown extends Figure {
  /** The name of the result, control or cell that shows it, or its sentence. */
  readonly name: string;
  readonly named: boolean;
  /** A control's own setting, not something the example worked out. */
  readonly setting: boolean;
}
export type Verdict =
  /** On screen at the start. */
  | 'agrees'
  /** The person's own figure, or an assumption written into the program. */
  | 'given'
  /** On screen once a control is set to what the sentence names. */
  | 'elsewhere'
  /** The sum, difference, product or ratio of two figures on screen or given. */
  | 'worked'
  /** The example shows another amount for the same thing. */
  | 'differs'
  /** Nothing on screen to compare it with. */
  | 'unshown';
export type Judged = Figure & { verdict: Verdict; against?: string };

const currencies: Record<string, string> = {
  $: '$',
  '£': '£',
  '€': '€',
  '¥': '¥',
  '₹': '₹',
  usd: '$',
  dollar: '$',
  gbp: '£',
  pound: '£',
  eur: '€',
  euro: '€',
  jpy: '¥',
  yen: '¥',
};
const units: Record<string, string> = {
  percent: '%',
  hr: 'hour',
  h: 'hour',
  min: 'minute',
  sec: 'second',
  s: 'second',
  yr: 'year',
  litre: 'l',
  liter: 'l',
  gram: 'g',
  metre: 'm',
  meter: 'm',
  kilometre: 'km',
  kilometer: 'km',
  '°': 'degree',
  '°c': 'degree',
  // Never compared with a plain degree, which is taken for Celsius.
  '°f': '°f',
};
const scales: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  million: 1e6,
  m: 1e6,
  bn: 1e9,
  b: 1e9,
  billion: 1e9,
};
const months =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const dayBefore = new RegExp(`\\b${months}\\.?\\s*$`, 'i');
const dayAfter = new RegExp(`^${months}$`, 'i');
const number =
  /(?<![\p{L}\d#/:.,^])([$£€¥₹])?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:(k)\b|(m|bn|b)\b(?:(?=\s?[$£€¥₹])|(?<=[$£€¥₹]\s?[\d.,]+[mbn]+))|\s?(thousand|million|billion)\b)?(?![\d:]|[,./]\d)([- ]?)(°[CF]\b|[$£€¥₹%Ω°]|\p{L}[\p{L}²³]*(?:\/\p{L}[\p{L}²³]*)?)?/giu;
const looseWords =
  /(?:\b(?:about|around|roughly|approximately|approx\.?|nearly|almost|over|under|above|below|than|some|near|to)|[~≈])\s*$/i;

/** Which kind of amount a word after a number names. */
function kindOf(word = '') {
  const lower = word.toLowerCase();
  const one = lower.length > 2 ? lower.replace(/(?<=[^s])s$/, '') : lower;
  return currencies[one] ?? units[lower] ?? units[one] ?? one;
}
/** Words that follow a number without naming what it counts. */
const joining =
  /^(?:a|an|after|and|as|at|away|because|before|but|by|down|each|every|extra|for|from|if|in|is|less|long|more|of|off|on|once|only|or|out|over|per|so|than|that|the|then|through|times|to|under|until|up|when|while|with|would|you|your|versus|vs)$/i;
const strong = (kind: string) => kind === '%' || kind in currencies;
function placeOf(digits: string, fraction = '') {
  if (fraction) return 10 ** (1 - fraction.length);
  // "48,000" is a rounded number. Its first two digits always count.
  const zeros = /0*$/.exec(digits)?.[0].length ?? 0;
  return 10 ** Math.max(0, Math.min(zeros, digits.length - 2));
}

/** Prose only: no code, links, headings, list numbers or marks. */
function plain(markdown: string) {
  return markdown
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm, '\n')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\]\([^)\n]*\)/g, ']')
    .replace(/https?:\S+/g, ' ')
    .replace(/^#{1,6} .*$/gm, '')
    .replace(/^[^\S\n]*\d+[.)]\s+/gm, '')
    .replace(/^[^\S\n]*[-*+>]\s+/gm, '')
    .replace(/[*_]{1,3}(?=\S)|(?<=\S)[*_]{1,3}/g, '')
    .replace(/[−]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ');
}
function sentences(text: string) {
  return text
    .split(/\n+/)
    .flatMap((line) =>
      line.split(/(?<=[.!?][)”"’']?)\s+(?=[\p{Lu}\d$£€¥“"(])/u)
    )
    .filter((s) => s.trim());
}

function read(context: string, prose: boolean): Figure[] {
  const found: (Figure & { end: number })[] = [];
  for (const m of context.matchAll(number)) {
    const [whole, sign, digits, fraction, k, m1, word, , after = ''] = m;
    const start = m.index + whole.length - whole.trimStart().length;
    const before = context.slice(0, m.index);
    const unit = joining.test(after) ? '' : after;
    const kind = sign ?? kindOf(unit);
    const written = whole
      .slice(0, whole.length - (unit ? 0 : after.length))
      .trim()
      .replace(/-$/, '');
    const plainYear =
      !sign &&
      !fraction &&
      !k &&
      !m1 &&
      !word &&
      !strong(kind) &&
      /^(1\d|20)\d\d$/.test(digits);
    if (prose && plainYear) continue;
    if (prose && (dayBefore.test(before) || dayAfter.test(after))) continue;
    const scale = scales[(k ?? m1 ?? word ?? '').toLowerCase()] ?? 1;
    const bare = digits.replace(/,/g, '');
    found.push({
      at: start,
      end: start + written.length,
      text: written,
      value: Number(bare + (fraction ?? '')) * scale,
      kind,
      place: placeOf(bare, fraction) * scale,
      loose: looseWords.test(before),
      context,
    });
  }
  // "2 hours 30 minutes" is one amount.
  const list: typeof found = [];
  const parts: Record<string, [string, number]> = {
    year: ['month', 12],
    hour: ['minute', 60],
    minute: ['second', 60],
  };
  for (const f of found) {
    const last = list.at(-1);
    const [next, of] = parts[last?.kind ?? ''] ?? [];
    if (
      last &&
      of &&
      f.kind === next &&
      f.value < of &&
      /^[,\s]*(?:and\s+)?$/.test(context.slice(last.end, f.at))
    )
      list[list.length - 1] = {
        ...last,
        end: f.end,
        text: context.slice(last.at, f.end).trim(),
        value: last.value + f.value / of,
        place: f.place / of,
      };
    else list.push(f);
  }
  if (!prose) return list;
  // Both ends of a range go.
  const ends = new Set<number>();
  list.forEach((f, i) => {
    const next = list[i + 1];
    if (!next) return;
    const between = context.slice(f.end, next.at);
    const lead = context.slice(0, f.at);
    if (
      /^\s?[-–—]\s?$/.test(between) ||
      (/^\s*to\s+$/.test(between) &&
        !/\b(?:rises?|rose|grows?|grew|falls?|fell|drops?|dropped|goes|went|up|down|increases?|increased|decreases?|decreased|changes?|changed|cuts?)\b/i.test(
          lead
        )) ||
      (/^\s*(?:and|to|or)\s+$/.test(between) && /\bbetween\s*$/i.test(lead))
    )
      ends.add(i).add(i + 1);
  });
  return list.filter((_, i) => !ends.has(i));
}
/** The figures in the words of an answer. */
export function figuresIn(markdown: string): Figure[] {
  return sentences(plain(markdown)).flatMap((s) => read(s, true));
}

/** Every figure a frame puts on screen, with the words beside it. */
export function shownFigures(frame: {
  readonly nodes: readonly Item[];
}): Shown[] {
  const list: Shown[] = [];
  /** Text without a name of its own is named by its sentence. */
  const say = (text: unknown, name = '', setting = false) => {
    if (typeof text !== 'number' && typeof text !== 'string') return;
    for (const sentence of sentences(String(text).replace(/−/g, '-')))
      for (const f of read(sentence, false))
        list.push({
          ...f,
          name: name || sentence,
          named: !!name,
          context: `${name} ${sentence}`,
          setting,
        });
  };
  const exact = (value: number, kind: string, name: string, setting = false) =>
    list.push({
      text: String(value),
      value,
      kind,
      place: 0,
      loose: false,
      at: 0,
      name,
      named: true,
      context: `${name} ${value}`,
      setting,
    });
  for (const node of frame.nodes)
    for (const p of node.items ?? [node]) {
      if (p.tag === 'table') {
        for (const row of p.rows)
          row.forEach((cell: unknown, c: number) =>
            say(cell, `${row[0]} ${p.head?.[c] ?? ''}`)
          );
        continue;
      }
      if (p.tag === 'chart') {
        say(p.label);
        for (const label of p.labels ?? []) say(label, p.label);
        for (const [name, amounts] of p.series ?? [])
          amounts.forEach((v: number, i: number) =>
            exact(
              v,
              kindOf(p.unit),
              `${p.label} ${name} ${p.labels[i]}`,
              !!p.change
            )
          );
        continue;
      }
      if (p.tag === 'facts') {
        say(p.label);
        for (const [name, value] of p.rows) say(value, name);
        continue;
      }
      if (p.tag === 'meter') {
        say(p.label);
        const kind = kindOf(p.unit);
        if (p.kind === 'stack')
          for (const [name, amount] of p.parts ?? []) exact(amount, kind, `${p.label} ${name}`);
        else exact(p.value, kind, p.label);
        say(p.display, p.label);
        for (const [at, name] of p.marks ?? []) exact(at, kind, `${p.label} ${name}`);
        continue;
      }
      if (p.tag === 'code') {
        // What a listing quotes is not a result of the answer.
        say(p.label);
        continue;
      }
      if (p.tag === 'formula') {
        say(p.label);
        for (const line of p.lines) say(line, p.label);
        continue;
      }
      if (p.tag === 'tokens') {
        say(p.label);
        for (const [text, means] of p.parts) say(means, text);
        continue;
      }
      if (p.tag === 'steps') {
        say(p.label);
        for (const [text, detail] of p.items) {
          say(text);
          say(detail, text);
        }
        continue;
      }
      if (['plot', 'timeline', 'sequence', 'graph'].includes(p.tag)) {
        // All it shows, as it says so itself. Where a mark or a handle is, is a setting.
        say(p.label);
        const whole = p.tag === 'plot' || p.tag === 'timeline';
        // Those two say everything in one line. The others begin with their name.
        for (const line of (describePart(p) ?? '').split('\n').slice(whole || !p.label ? 0 : 1))
          say(line, whole ? p.label : '', !!(p.scrub || p.drag));
        continue;
      }
      if (['map', 'compass', 'vectors', 'runway', 'cells', 'player', 'numberline', 'strip', 'distribution'].includes(p.tag)) {
        // All it shows, as it says so itself: the bearings and ranges of a map
        // and a compass, the amounts that arrows come to, the distances of a
        // runway, what cells hold, and the step of a player. Where the reader
        // put a thing is a setting: the aircraft, the first needle or arrow,
        // and the step.
        say(p.label);
        const moved = p.tag === 'map' && p.drag ? p.places[p.move][0] + ' (' : undefined;
        partLines(p).forEach((line, at) => {
          // A map, a compass and arrows begin with their name, which is said.
          if (!at && ['map', 'compass', 'vectors'].includes(p.tag)) return;
          const setting =
            p.tag === 'player' ||
            (p.tag === 'numberline' && !!p.scrub && line.startsWith('Marked at ')) ||
            (moved !== undefined && line.startsWith(moved)) ||
            (at === 1 && !!(p.tag === 'compass' ? p.change : p.tag === 'vectors' && p.drag)) ||
            (p.tag === 'runway' && !!p.scrub && line.startsWith('Aircraft at '));
          say(line, '', setting);
        });
        continue;
      }
      const control =
        p.tag === 'input' || p.tag === 'select' || p.tag === 'choice';
      // A time of day is on screen as a clock has it, and as its minutes.
      if (p.type === 'time') say(timeText(p.value), p.label, true);
      if (p.tag === 'metric') say(p.detail, p.label);
      if (typeof p.value === 'number' && p.tag === 'input')
        exact(p.value, '', p.label ?? '', true);
      if (p.options) say(p.options[p.value], p.label, true);
      say(p.display, p.label, true);
      say(p.label, '', control);
      say(p.text, p.tag === 'metric' ? p.label : '');
    }
  return list;
}

const common = new Set(
  'about above after again almost also another around because been before being below between both cannot change changes does each else enough even every example first from gives have here high into just keep less like made make makes many mean means more most much near need needs next once only other over same should show shows some start starting starts still such than that their them then there these they this those though through under until using very want what when where which while will with within without would your yours'.split(
    ' '
  )
);
/** The words a sentence and a label can share, without their endings. */
function topics(text: string) {
  const list = new Set<string>();
  for (const [word] of text.toLowerCase().matchAll(/\p{L}{3,}/gu))
    if (!common.has(word) && !(word in units) && !(kindOf(word) in units))
      list.add(word.replace(/(?:ing|ed|es|s|e|ly)$/, '').slice(0, 7));
  return list;
}
function shared(a: string, b: string) {
  const other = topics(b);
  return [...topics(a)].filter((t) => other.has(t)).length;
}

/** Same amount, once each is rounded no finer than the other. */
const matches = (f: Figure, value: number, place: number, free = 0) =>
  Math.abs(f.value - Math.abs(value)) <=
  Math.max(f.place / 2, place / 2, free) * (1 + 1e-9) + 1e-9;
const compatible = (a: string, b: string) =>
  a === b || !strong(a) || !strong(b);
const onScreen = (f: Figure, frame: readonly Shown[]) =>
  frame.find(
    (s) =>
      compatible(f.kind, s.kind) &&
      (matches(f, s.value, s.place) ||
        // "About" allows more, but only for the thing it is said of.
        (f.loose &&
          matches(
            f,
            s.value,
            0,
            Math.max(f.place, Math.abs(s.value) * 0.025)
          ) &&
          shared(f.context, s.name) > 0))
  );
/** A sentence about how the example itself begins. */
const opening =
  /\b(?:it|example|model|simulation|calculator|guide|chart|slider|sliders|control|controls|timer)\b[^.;]{0,24}\b(?:starts?|begins?|opens?)\b(?: (?:at|with|on|from))/i;

function announcesStart(f: Figure) {
  const start = opening.exec(f.context);
  return (
    !!start &&
    f.at > start.index &&
    !/[.;:]\s/.test(f.context.slice(start.index, f.at))
  );
}
/** Whether two of some amounts make this one. */
function combines(value: number, step: number, from: readonly number[]) {
  const list = [...new Set(from)];
  const near = (v: number) => Math.abs(v - value) <= step / 2 + 1e-9;
  return list.some((a, i) =>
    list.some(
      (b, j) =>
        near(a * b) ||
        (i !== j &&
          (near(a - b) ||
            near(a + b) ||
            (!!b && (near(a / b) || near((a / b) * 100)))))
    )
  );
}
const difference =
  'cheaper|dearer|lower|higher|less|more|fewer|extra|longer|shorter|faster|slower|sooner|earlier|later';
const changeAfter = new RegExp(
  `^\\S*[^\\s,;:](?:\\s(?:an?|per|each|every)\\s\\p{L}+)?\\s(?:${difference})\\b`,
  'iu'
);
const changeNamed = new RegExp(
  `\\b(?:${difference}|by|change|difference|sav(?:es?|ed|ings?))\\b`,
  'i'
);
/** "Cuts it by $40" and "$40 lower" say how far, not how much. */
const isChange = (f: Figure) =>
  /\bby\s+(?:(?:about|around|roughly|approximately|nearly|almost|over|only|just|another)\s+)?$/i.test(
    f.context.slice(0, f.at)
  ) || changeAfter.test(f.context.slice(f.at));
/** What the example shows for the same thing, when it is another amount. */
function rival(f: Figure, results: readonly Shown[]) {
  let best = 0;
  let against: string | undefined;
  const change = isChange(f);
  for (const s of results) {
    // Two bare numbers may count anything, so they are never compared.
    if (!f.kind || s.kind !== f.kind || !s.value) continue;
    if (change && !changeNamed.test(s.context)) continue;
    const ratio = f.value / Math.abs(s.value);
    const near = ratio > 0.75 && ratio < 1.33;
    const same = shared(f.context, s.name);
    const share = same / Math.max(topics(s.name).size, 1);
    // A distant amount is rarely about the same thing, unless it is called
    // the same. A sentence has more chance words than a name.
    const about = near
      ? share > 0.33 && (same > 1 || s.named)
      : s.named && f.context.toLowerCase().includes(s.name.toLowerCase());
    if (!about || share <= best) continue;
    best = share;
    against = s.context.trim();
  }
  return against;
}

export interface Compared {
  /** The answer without its programs. */
  readonly words: string;
  /** What its examples show before anyone touches them. */
  readonly shown: readonly Shown[];
  /** Everything the person wrote so far. */
  readonly questions: readonly string[];
  /** The words of the replies before this one. */
  readonly earlier?: readonly string[];
  /** The programs themselves. */
  readonly source: string;
  /** What is on screen with the controls set as the figure's sentence says. */
  readonly at?: (figure: Figure) => Iterable<readonly Shown[]>;
}
export function compareWords({
  words,
  shown,
  questions,
  earlier = [],
  source,
  at,
}: Compared): Judged[] {
  const asked = questions
    .flatMap((q) => sentences(q).flatMap((s) => read(s, false)))
    .concat(earlier.flatMap(figuresIn));
  const literals = [...source.matchAll(/(?<![\w.])\d+(?:\.\d+)?/g)].map(([n]) =>
    Number(n)
  );
  const found = figuresIn(words);
  const known = [...asked, ...shown].map((k) => Math.abs(k.value));
  const results = shown.filter((s) => !s.setting);
  const judged = found.map((f): Judged => {
    if (onScreen(f, shown)) return { ...f, verdict: 'agrees' };
    if (announcesStart(f)) {
      const setting = shown.find(
        (s) => s.setting && f.kind && s.kind === f.kind
      );
      if (setting)
        return { ...f, verdict: 'differs', against: setting.context.trim() };
    }
    if (
      asked.some(
        (a) => compatible(f.kind, a.kind) && matches(f, a.value, a.place)
      ) ||
      literals.some((n) =>
        [n, n * 100, n * 1000].some((v) => Math.abs(v - f.value) < 1e-9)
      )
    )
      return { ...f, verdict: 'given' };
    // The rows of a table list many settings on purpose.
    if (f.kind && !f.context.trimStart().startsWith('|'))
      for (const frame of at?.(f) ?? [])
        if (
          onScreen(
            f,
            frame.filter((s) => !s.setting && s.kind === f.kind)
          )
        )
          return { ...f, verdict: 'elsewhere' };
    const exact = Math.min(f.place, 1);
    const beside = found.flatMap((o) => (o.value === f.value ? [] : [o.value]));
    if (
      combines(f.value, exact, known) ||
      combines(f.value, exact, [...beside, ...asked.map((a) => a.value)])
    )
      return { ...f, verdict: 'worked' };
    const other = rival(f, results);
    if (other) return { ...f, verdict: 'differs', against: other };
    return {
      ...f,
      verdict: combines(f.value, f.place, known) ? 'worked' : 'unshown',
    };
  });
  // Next to a figure the example opens with, the others are comparisons.
  const anchored = judged.some(
    (f) => f.verdict === 'agrees' && f.kind && onScreen(f, results)
  );
  return judged.map((f) =>
    f.verdict === 'elsewhere' && anchored ? { ...f, verdict: 'worked' } : f
  );
}

/** The share of a reply, from 0 to 1, that repeats runs of five words. */
export function repetition(earlier: string, later: string) {
  const split = (text: string) =>
    plain(text)
      .toLowerCase()
      .match(/[\p{L}\d]+(?:[.,’'][\p{L}\d]+)*/gu) ?? [];
  const size = 5;
  const run = (list: string[], i: number) => list.slice(i, i + size).join(' ');
  const old = split(earlier);
  const seen = new Set(old.map((_, i) => run(old, i)));
  const now = split(later);
  const again = new Set<number>();
  for (let i = 0; i + size <= now.length; i++)
    if (seen.has(run(now, i))) for (let k = 0; k < size; k++) again.add(i + k);
  return now.length ? again.size / now.length : 0;
}

/** An answer without its programs. */
export function withoutPrograms(text: string) {
  return readReply(text).copyText;
}

/** The share of a program's lines that an earlier one already had. */
export function repeatedLines(earlier: string, later: string) {
  const lines = (source: string) =>
    source
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 8);
  const old = new Set(lines(earlier));
  const now = lines(later);
  return now.length
    ? now.filter((line) => old.has(line)).length / now.length
    : 0;
}

/**
 * The share of the sentences of a reply that say again what one sentence of
 * an earlier reply said, in the same or other words.
 */
export function restated(earlier: string, later: string) {
  const said = figureless(earlier);
  const now = figureless(later).filter((words) => words.size > 3);
  const again = now.filter((words) =>
    said.some(
      (old) => [...words].filter((w) => old.has(w)).length >= words.size * 0.6
    )
  );
  return now.length ? again.length / now.length : 0;
}
const figureless = (text: string) => sentences(plain(text)).map(topics);
