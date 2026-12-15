'use client';

import { useMemo, type HTMLAttributes } from 'react';
import { escapeLikeReact, unpackCode } from '../../../lib/packed-code';

interface PackedCodeLinesProps extends HTMLAttributes<HTMLElement> {
  'data-code-styles': string;
  'data-code-text': string;
  'data-code-runs': string;
}

/**
 * The `<code>` of a highlighted block, rebuilt from what `rehypePackedCode`
 * sent. The markup is the one React would have written for the highlighter's
 * own elements, so the server HTML and the hydrated DOM are unchanged.
 */
export function PackedCodeLines({
  'data-code-styles': styles,
  'data-code-text': text,
  'data-code-runs': runs,
  ...props
}: PackedCodeLinesProps) {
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
        escapeLikeReact
      ),
    [styles, text, runs]
  );
  return <code {...props} dangerouslySetInnerHTML={{ __html: html }} />;
}
