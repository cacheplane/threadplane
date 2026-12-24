import { codeToTokens } from 'shiki';
import { codeColorReplacements } from '@threadplane/cockpit-shell';
import type { ApiToken } from '../../../lib/api-reference-model';
import { Pre } from '../mdx/CodeBlock';
import { packCodeLines } from '../../../lib/packed-code';
import {
  ApiCodeLines,
  type ApiCodeLinesProps,
  type ApiCodeSegment,
} from './ApiCodeLines';

/** The packed form, or null when the tokens cannot be written that way. */
export function packApiCode(
  segments: ApiCodeSegment[][]
): ApiCodeLinesProps | null {
  const packed = packCodeLines(segments);
  if (!packed) return null;
  const hrefs: string[] = [];
  const links: string[] = [];
  segments.flat().forEach(({ href }, ordinal) => {
    if (!href) return;
    if (!hrefs.includes(href)) hrefs.push(href);
    links.push(`${ordinal.toString(36)}:${hrefs.indexOf(href).toString(36)}`);
  });
  return { ...packed, hrefs, links: links.join(' ') };
}

/** Highlight exact declaration text, splitting syntax tokens at reference edges. */
export async function ApiCode({
  tokens,
  copy = true,
}: {
  tokens: ApiToken[];
  /** A preview of text shown in full elsewhere offers no Copy button. */
  copy?: boolean;
}) {
  const Block = copy ? Pre : 'pre';
  let position = 0;
  const ranges = tokens.flatMap((token) => {
    const start = position;
    position += token.text.length;
    return token.href ? [{ start, end: position, href: token.href }] : [];
  });
  const code = tokens.map((token) => token.text).join('');
  const highlighted = await codeToTokens(code, {
    lang: 'typescript',
    theme: 'tokyo-night',
    colorReplacements: codeColorReplacements,
  });
  // Each syntax token, cut wherever a reference starts or ends inside it.
  const segments: ApiCodeSegment[][] = highlighted.tokens.map((line) =>
    line.flatMap((token) => {
      const start = token.offset;
      const end = start + token.content.length;
      const boundaries = [
        ...new Set([
          start,
          end,
          ...ranges
            .flatMap((range) => [range.start, range.end])
            .filter((edge) => edge > start && edge < end),
        ]),
      ].sort((a, b) => a - b);
      return boundaries.slice(0, -1).map((edge, index) => ({
        style: token.color ?? null,
        text: token.content.slice(edge - start, boundaries[index + 1] - start),
        href: ranges.find(
          (candidate) => candidate.start <= edge && candidate.end > edge
        )?.href,
      }));
    })
  );
  const lines = packApiCode(segments) ?? { lines: segments };
  return (
    <Block
      className="api-reference-code"
      tabIndex={0}
      aria-label="TypeScript declaration"
    >
      <code>
        <ApiCodeLines {...lines} />
      </code>
    </Block>
  );
}
