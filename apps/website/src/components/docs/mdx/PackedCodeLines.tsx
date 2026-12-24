'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
} from 'react';
import { escapeLikeReact, unpackCode, type PackedCode } from '../../../lib/packed-code';
import { Pre } from './CodeBlock';

interface PackedCodeLinesProps extends HTMLAttributes<HTMLElement> {
  'data-code-styles': string;
  'data-code-text': string;
  'data-code-runs': string;
}

// The run string grows with the number of tokens. Several medium fences
// together can cost as much layout work as a full example file when opening
// a guide. Keep the escaped source in the HTML for search, copy and layout.
const EAGER_RUN_LIMIT = 256;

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
  const large = runs.length > EAGER_RUN_LIMIT;
  const highlight = !large || nearby;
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
  // Even short, eagerly highlighted fences can add hundreds of offscreen
  // tokens to the first layout. Reserve one line height per source line so
  // the browser can skip layout while keeping the text for find and copy.
  const style = {
    ...props.style,
    '--docs-code-lines': text.split('\n').length,
  } as CSSProperties;
  return (
    <code
      {...props}
      data-deferred-code
      style={style}
      ref={ref}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
