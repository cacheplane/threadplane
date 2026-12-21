import type { ComponentType } from 'react';
// Loaded on demand: only the post that opens with a figure downloads its code.
import { RecordsFigure } from './lazy-figures';
import { LaunchVideoFigure } from './release-0-4-0/LaunchVideoFigure';

/**
 * Figures a post can open with, keyed by the `leadFigure` frontmatter value.
 * The post page renders the figure between the header and the article, so a
 * full-width figure can span above the contents rail.
 */
export const leadFigures: Record<string, ComponentType> = {
  'traces-records': RecordsFigure,
  'release-0-4-0-video': LaunchVideoFigure,
};

/** The lead figure for a post, or null; an unknown key fails the build. */
export function leadFigureFor(key: string | undefined, slug: string): ComponentType | null {
  if (!key) return null;
  const figure = leadFigures[key];
  if (!figure) throw new Error(`Unknown leadFigure "${key}" in ${slug}.`);
  return figure;
}
