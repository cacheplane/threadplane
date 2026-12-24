import type { Post } from './blog';

/**
 * Generated cover art for blog posts.
 *
 * Covers are plain SVG strings, not React, so the same art renders in post
 * cards, in the featured card, and as an image inside the Satori share card
 * (which cannot read CSS). They borrow the diagram kit's vocabulary: rounded
 * nodes, thin edges, pills.
 */
export const COVER_MOTIFS = ['records', 'stack', 'flow', 'grid', 'orbit', 'split'] as const;
export const COVER_TONES = ['navy', 'cream', 'steel'] as const;

export type CoverMotif = (typeof COVER_MOTIFS)[number];
export type CoverTone = (typeof COVER_TONES)[number];
export interface Cover {
  motif: CoverMotif;
  tone: CoverTone;
}

const PAIRS = COVER_MOTIFS.length * COVER_TONES.length;

/**
 * The i-th cover in a cycle of every motif and tone pair, ordered so that
 * neighbours always differ in both motif and tone.
 */
function nthCover(i: number): Cover {
  const n = ((i % PAIRS) + PAIRS) % PAIRS;
  const motif = COVER_MOTIFS[n % COVER_MOTIFS.length];
  const tone = COVER_TONES[(n + Math.floor(n / COVER_MOTIFS.length)) % COVER_TONES.length];
  return { motif, tone };
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function isMotif(value: string): value is CoverMotif {
  return (COVER_MOTIFS as readonly string[]).includes(value);
}

/**
 * A post's cover. Its place in the archive, oldest first, picks the default,
 * so publishing a new post never changes an older post's cover. A `cover` in
 * frontmatter picks the motif; the tone still comes from the archive.
 */
export function coverFor(post: Post, oldestFirst: readonly Post[]): Cover {
  const index = oldestFirst.findIndex((p) => p.slug === post.slug);
  const base = nthCover(index >= 0 ? index : hash(post.slug));
  const chosen = post.frontmatter.cover;
  if (chosen === undefined) return base;
  if (!isMotif(chosen)) {
    throw new Error(
      `Blog post ${post.slug} has unknown cover "${chosen}". Use one of: ${COVER_MOTIFS.join(', ')}.`,
    );
  }
  return { motif: chosen, tone: base.tone };
}

interface Palette {
  ground: string;
  line: string;
  fill: string;
  accent: string;
  soft: string;
}

const PALETTES: Record<CoverTone, Palette> = {
  navy: { ground: '#15253e', line: '#fff4d6', fill: '#22385b', accent: '#e1a100', soft: '#3b5b8c' },
  cream: { ground: '#fff4d6', line: '#15253e', fill: '#ffffff', accent: '#e1a100', soft: '#f0dca6' },
  steel: { ground: '#3b5b8c', line: '#ffffff', fill: '#4a6b9d', accent: '#ffd56b', soft: '#6582ad' },
};

type Draw = (p: Palette) => string;

const rect = (x: number, y: number, w: number, h: number, r: number, fill: string, stroke = 'none', sw = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, sw = 2) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
const circle = (cx: number, cy: number, r: number, fill: string, stroke = 'none', sw = 0) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const textBars = (x: number, y: number, widths: number[], color: string) =>
  widths.map((w, i) => rect(x, y + i * 16, w, 6, 3, color)).join('');

const MOTIFS: Record<CoverMotif, Draw> = {
  // Three stacked records joined by one thread: what you saw, what you saved, what ran.
  records: (p) =>
    [
      line(150, 92, 150, 238, p.accent, 3),
      ...[0, 1, 2].map((i) => {
        const y = 52 + i * 78;
        const x = 120 + i * 40;
        return [
          rect(x, y, 330 - i * 20, 62, 12, p.fill, p.line, 2),
          circle(150, y + 31, 7, i === 1 ? p.accent : p.ground, p.line, 2),
          textBars(x + 54, y + 18, [170 - i * 30, 110], p.soft),
        ].join('');
      }),
    ].join(''),
  // Layers, one of them lit.
  stack: (p) =>
    [0, 1, 2, 3]
      .map((i) => {
        const y = 60 + i * 52;
        const lit = i === 1;
        return [
          rect(130, y, 340, 40, 20, lit ? p.accent : p.fill, p.line, 2),
          textBars(160, y + 17, [lit ? 140 : 90], lit ? p.ground : p.soft),
          circle(440, y + 20, 6, lit ? p.ground : p.soft),
        ].join('');
      })
      .join(''),
  // Three nodes and the edges between them.
  flow: (p) =>
    [
      line(198, 158, 252, 158, p.line, 2),
      line(348, 158, 402, 158, p.line, 2),
      `<path d="M244 151 L254 158 L244 165" fill="none" stroke="${p.line}" stroke-width="2"/>`,
      `<path d="M394 151 L404 158 L394 165" fill="none" stroke="${p.line}" stroke-width="2"/>`,
      ...[100, 250, 400].map((x, i) =>
        [
          rect(x, 118, 100, 80, 14, i === 1 ? p.accent : p.fill, p.line, 2),
          textBars(x + 18, 146, [64, 40], i === 1 ? p.ground : p.soft),
        ].join(''),
      ),
      rect(250, 222, 100, 22, 11, 'none', p.line, 1.5),
    ].join(''),
  // Trials as cells; two of them failed.
  grid: (p) =>
    Array.from({ length: 30 }, (_, i) => {
      const col = i % 10;
      const row = Math.floor(i / 10);
      const failed = i === 6 || i === 23;
      return rect(115 + col * 38, 88 + row * 50, 28, 36, 7, failed ? p.accent : p.fill, failed ? p.accent : p.line, 1.5);
    }).join(''),
  // One agent and what orbits it.
  orbit: (p) =>
    [
      circle(300, 158, 108, 'none', p.soft, 1.5),
      circle(300, 158, 68, 'none', p.line, 1.5),
      circle(300, 158, 30, p.accent),
      circle(300, 50, 12, p.fill, p.line, 2),
      circle(408, 158, 12, p.fill, p.line, 2),
      circle(252, 219, 10, p.fill, p.line, 2),
      circle(232, 158, 8, p.line),
    ].join(''),
  // Two panels: before and after.
  split: (p) =>
    [
      rect(96, 64, 190, 188, 14, p.fill, p.line, 2),
      rect(314, 64, 190, 188, 14, p.fill, p.line, 2),
      textBars(120, 92, [120, 90, 140], p.soft),
      textBars(338, 92, [120, 90], p.soft),
      rect(338, 150, 140, 30, 15, p.accent),
      rect(120, 150, 140, 30, 15, 'none', p.soft, 2),
      line(300, 80, 300, 236, p.line, 1.5),
    ].join(''),
};

/** A cover as a 600×315 SVG document with no external references. */
export function renderCoverSvg(cover: Cover): string {
  const palette = PALETTES[cover.tone];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 315" width="600" height="315">` +
    rect(0, 0, 600, 315, 0, palette.ground) +
    MOTIFS[cover.motif](palette) +
    `</svg>`
  );
}

/** A cover as a data URI, for `<img>` (the share card) and CSS backgrounds. */
export function coverDataUri(cover: Cover): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(renderCoverSvg(cover))}`;
}
