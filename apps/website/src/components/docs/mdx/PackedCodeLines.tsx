'use client';

import { useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react';
import { escapeLikeReact, unpackCode } from '../../../lib/packed-code';

interface PackedCodeLinesProps extends HTMLAttributes<HTMLElement> {
  'data-code-styles': string;
  'data-code-text': string;
  'data-code-runs': string;
}

// The run string grows with the number of tokens. A full example file can
// otherwise add thousands of spans before the reader reaches it. Keep each
// line and its escaped text in the HTML for search, copy, and stable layout.
const EAGER_RUN_LIMIT = 1024;

export function PackedCodeLines({
  'data-code-styles': styles,
  'data-code-text': text,
  'data-code-runs': runs,
  ...props
}: PackedCodeLinesProps) {
  const ref = useRef<HTMLElement>(null);
  const [nearby, setNearby] = useState(false);
  const highlight = runs.length <= EAGER_RUN_LIMIT || nearby;
  useEffect(() => {
    const code = ref.current;
    if (highlight || !code) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNearby(true);
      },
      // Guides scroll inside the workspace. Blog articles scroll the window.
      { root: code.closest('.docs-workspace-article'), rootMargin: '600px 0px' }
    );
    observer.observe(code);
    return () => observer.disconnect();
  }, [highlight]);

  const html = useMemo(
    () =>
      unpackCode(
        {
          open: '',
          close: '',
          line: '<span data-line="">',
          styles: styles ? styles.split('\n') : [],
          text,
          runs,
        },
        escapeLikeReact,
        highlight
      ),
    [styles, text, runs, highlight]
  );
  return <code {...props} ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}
