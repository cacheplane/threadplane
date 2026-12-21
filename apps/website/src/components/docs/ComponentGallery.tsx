'use client';

import { useContext } from 'react';
import { WebsiteWorkspaceLayoutContext } from '../workspace/WebsiteWorkspaceRoot';
import galleries from '../../lib/docs-galleries.json';

export function ComponentGallery({ library }: { library: keyof typeof galleries }) {
  const layout = useContext(WebsiteWorkspaceLayoutContext);
  // The workspace replaces its initial server article. Reserve the same space
  // there so the iframe loads once and early edits survive the handoff.
  if (layout?.activeToken === null) {
    return <div className="docs-component-gallery" aria-hidden="true" />;
  }

  const gallery = galleries[library];
  return (
    <iframe
      title={gallery.frameTitle}
      src={gallery.entry + '?embed'}
      loading="lazy"
      className="docs-component-gallery"
    />
  );
}
