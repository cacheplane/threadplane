import type { ReactNode } from 'react';
import { DocsTOC } from '../docs/DocsTOC';
import type { DocHeading } from '../../lib/extract-headings';

/**
 * The post body: a sticky contents rail on the left (from 1024px) and the
 * article. Below 1024px the rail hides and a collapsible contents list opens
 * the article instead. A post with no headings gets neither.
 */
export function BlogPostLayout({
  headings,
  children,
}: {
  headings: Pick<DocHeading, 'id' | 'text' | 'level'>[];
  children: ReactNode;
}) {
  const hasRail = headings.length > 0;
  return (
    <div className="blog-post-layout" data-rail={hasRail ? 'left' : 'none'}>
      {hasRail ? (
        <div className="blog-post-rail">
          <DocsTOC headings={headings} />
        </div>
      ) : null}
      <div className="blog-post-article">
        {hasRail ? (
          <details className="blog-mobile-toc">
            <summary>In this article</summary>
            <nav aria-label="Article contents">
              {headings.map((heading) => (
                <a key={heading.id} href={`#${heading.id}`} data-level={heading.level}>
                  {heading.text}
                </a>
              ))}
            </nav>
          </details>
        ) : null}
        {children}
      </div>
    </div>
  );
}
