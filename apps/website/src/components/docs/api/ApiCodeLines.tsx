'use client';

import { Fragment, type CSSProperties } from 'react';
import Link from 'next/link';
import { unpackCodeLines, type PackedCode } from '../../../lib/packed-code';

/** One highlighted run of a declaration; `href` when it names another API. */
export interface ApiCodeSegment {
  /** The token colour, or null where the theme gives none. */
  style: string | null;
  text: string;
  href?: string;
}

export type ApiCodeLinesProps =
  | { lines: ApiCodeSegment[][] }
  | (Pick<PackedCode, 'styles' | 'text' | 'runs'> & {
      /** Link targets, each named once. */
      hrefs: readonly string[];
      /**
       * Which segments are links: `segment:href` pairs in base 36, the
       * segment counted across the whole declaration and the href an index
       * into `hrefs`, separated by spaces.
       */
      links: string;
    });

function segments(props: ApiCodeLinesProps): ApiCodeSegment[][] {
  if ('lines' in props) return props.lines;
  const targets = new Map(
    props.links
      .split(' ')
      .filter(Boolean)
      .map((pair) => {
        const [segment, href] = pair.split(':');
        return [parseInt(segment, 36), props.hrefs[parseInt(href, 36)]];
      })
  );
  let ordinal = 0;
  return unpackCodeLines(props).map((line) =>
    line.map((token) => ({ ...token, href: targets.get(ordinal++) }))
  );
}

/**
 * The tokens of a declaration. `ApiCode` highlights on the server and sends
 * the result packed; the elements are built here, for the server HTML and
 * again for hydration, so the page does not also carry one serialized
 * element per token.
 */
export function ApiCodeLines(props: ApiCodeLinesProps) {
  const lines = segments(props);
  return lines.map((line, lineIndex) => (
    <Fragment key={lineIndex}>
      {line.map((segment, index) => {
        const content = (
          <span
            className="api-reference-highlight"
            style={
              {
                '--api-token-color': segment.style ?? undefined,
              } as CSSProperties
            }
          >
            {segment.text}
          </span>
        );
        return segment.href ? (
          <Link key={index} href={segment.href}>
            {content}
          </Link>
        ) : (
          <Fragment key={index}>{content}</Fragment>
        );
      })}
      {lineIndex < lines.length - 1 ? '\n' : ''}
    </Fragment>
  ));
}
