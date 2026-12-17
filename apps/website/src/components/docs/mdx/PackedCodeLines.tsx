'use client';

import { useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react';
import { escapeLikeReact, unpackCode, type PackedCode } from '../../../lib/packed-code';
import { Pre } from './CodeBlock';

interface PackedCodeLinesProps extends HTMLAttributes<HTMLElement> {
  'data-code-styles': string;
  'data-code-text': string;
  'data-code-runs': string;
}

// The run string grows with the number of tokens. A full example file can
// otherwise add thousands of spans before the reader reaches it. Keep the
// escaped source in the HTML for search, copy, and stable layout.
const EAGER_RUN_LIMIT = 1024;

/** The Code tab uses two themes. The reader always uses the dark tokens. */
export function PackedExample({
  file,
  language,
}: {
  file: PackedCode;
  language: string;
}) {
  // Match the MDX fence, which consumes one final newline.
  const trim = file.text.endsWith('\n');
  return (
    <figure data-rehype-pretty-code-figure="">
      <Pre
        tabIndex={0}
        data-language={language}
        data-theme="tokyo-night"
        className="mdx-packed-example"
      >
        <PackedCodeLines
          data-language={language}
          data-theme="tokyo-night"
          data-code-styles={file.styles.join('\n')}
          data-code-text={trim ? file.text.slice(0, -1) : file.text}
          data-code-runs={trim ? file.runs.slice(0, -1) : file.runs}
        />
      </Pre>
    </figure>
  );
}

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
