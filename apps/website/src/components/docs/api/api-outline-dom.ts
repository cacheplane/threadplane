import type { ApiOutlineItem } from '../../../lib/api-reference-outline';

/**
 * A symbol page's outline, read from the sections it rendered.
 *
 * `apiOutline()` describes the same list on the server, and the page marks
 * exactly those sections: an id on the section, an h2 or h3 as its first
 * heading. Reading it back here keeps the outline out of the page payload: a
 * large class would otherwise carry every member name and id twice more, once
 * as rail markup and once as its props.
 */
export function readApiOutline(root: ParentNode = document): ApiOutlineItem[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      '.api-reference-detail section[id] > :is(h2, h3)'
    ),
  ].map((heading) => ({
    id: (heading.parentElement as HTMLElement).id,
    text: heading.textContent ?? '',
    level: heading.tagName === 'H2' ? 2 : 3,
  }));
}
