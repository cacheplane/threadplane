'use client';
import { useEffect, useState } from 'react';
import type { ApiOutlineItem } from '../../../lib/api-reference-outline';
import { DocsTOC } from '../DocsTOC';
import { readApiOutline } from './api-outline-dom';

/**
 * The docs "On this page" rail for a symbol page. The server renders its empty
 * frame, so the article does not reflow; the entries come from the page's own
 * sections once it hydrates.
 */
export function ApiOutlineRail() {
  const [headings, setHeadings] = useState<ApiOutlineItem[]>([]);

  useEffect(() => {
    const article = document.querySelector('.api-reference-detail');
    const read = () => {
      const next = readApiOutline();
      setHeadings((current) =>
        current.length === next.length &&
        current.every((item, index) => item.id === next[index].id)
          ? current
          : next
      );
    };
    read();
    if (!article) return undefined;
    // A development render can stream sections in after this rail hydrates.
    const observer = new MutationObserver(read);
    observer.observe(article, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return <DocsTOC headings={headings} reserve />;
}
