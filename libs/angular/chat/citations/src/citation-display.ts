import type { Citation } from '@threadplane/core';
import {
  citationSourceVisual as sourceVisual,
  citationTypeMeta as typeMeta,
} from '@threadplane/content/messages';

export {
  citationTypeLabel,
  deriveDomain,
  deriveMonogram,
  deriveSourceType,
  formatPublished,
  monogramColor,
  monogramHue,
} from '@threadplane/content/messages';

// Keep the mutable Angular return types for consumers of the citations entry point.
/** Supported source categories used for citation icons and visual tones. */
export type CitationTypeIcon = 'web' | 'file' | 'app' | 'memory' | 'generic';

/** Normalized source type, label, icon, tone, and recognition status for citation display. */
export interface CitationTypeMeta {
  type: string;
  label: string | null;
  icon: CitationTypeIcon;
  tone: CitationTypeIcon;
  isKnown: boolean;
}

/** A citation source marker rendered from a provider image URL. */
export interface CitationImageVisual {
  kind: 'image';
  iconUrl: string;
}

/** A citation source marker rendered with a source-category icon and tone. */
export interface CitationTypeIconVisual {
  kind: 'type-icon';
  icon: CitationTypeIcon;
  tone: CitationTypeIcon;
  label: string | null;
}

/** A citation source marker rendered as a colored initial. */
export interface CitationMonogramVisual {
  kind: 'monogram';
  monogram: string;
  color: string;
}

/** The image, source-category icon, or monogram selected to identify a citation source. */
export type CitationSourceVisual =
  | CitationImageVisual
  | CitationTypeIconVisual
  | CitationMonogramVisual;

/** Derive the label, icon, and tone for a citation. */
export function citationTypeMeta(c: Citation): CitationTypeMeta {
  return typeMeta(c);
}

/** Choose the provider image, type icon, or monogram for a citation. */
export function citationSourceVisual(c: Citation): CitationSourceVisual {
  return sourceVisual(c);
}
