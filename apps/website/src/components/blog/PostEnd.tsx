import Link from 'next/link';
import { formatCardDate, getRelatedPosts, type Post } from '../../lib/blog';
import { getAuthor, type Author } from '../../lib/blog-authors';
import { PostCover } from './PostCover';
import { TagChips } from './TagChips';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function profileLinks(author: Author) {
  return [
    author.github ? { label: 'GitHub', href: `https://github.com/${author.github}` } : null,
    author.linkedin ? { label: 'LinkedIn', href: `https://www.linkedin.com/in/${author.linkedin}` } : null,
    author.twitter ? { label: 'X', href: `https://x.com/${author.twitter}` } : null,
  ].filter((link): link is { label: string; href: string } => link !== null);
}

/** The end of a post: who wrote it, where to go next, its tags, and more to read. */
export function PostEnd({ post }: { post: Post }) {
  const author = getAuthor(post.frontmatter.author);
  const links = profileLinks(author);
  const next = post.frontmatter.next;
  const tags = post.frontmatter.tags ?? [];
  const related = getRelatedPosts(post);

  return (
    <footer className="post-end">
      <div className="post-end-row" data-has-next={next ? '' : undefined}>
        <section className="post-end-author" aria-labelledby="post-end-author-label">
          <h2 id="post-end-author-label" className="sr-only">
            About the author
          </h2>
          {author.avatar ? (
            // The name is printed beside the photo.
            <img className="post-end-photo" src={author.avatar} alt="" width={56} height={56} />
          ) : (
            <span className="post-end-monogram" aria-hidden="true">
              {initials(author.name)}
            </span>
          )}
          <div className="post-end-author-copy">
            <p className="post-end-name">{author.name}</p>
            {author.role ? <p className="post-end-role">{author.role}</p> : null}
            {author.bio ? <p className="post-end-bio">{author.bio}</p> : null}
            {links.length > 0 ? (
              <p className="post-end-links">
                {links.map((link) => (
                  <a key={link.label} href={link.href} rel="me noopener" target="_blank">
                    {link.label}
                  </a>
                ))}
              </p>
            ) : null}
          </div>
        </section>
        {next ? (
          <Link className="post-end-next" href={next.href}>
            <span className="post-end-next-eyebrow">Next step</span>
            <span className="post-end-next-label">
              {next.label} <span aria-hidden="true">→</span>
            </span>
          </Link>
        ) : null}
      </div>
      {tags.length > 0 ? <TagChips tags={tags} /> : null}
      {related.length > 0 ? (
        <section className="post-end-related" aria-labelledby="post-end-related-label">
          <h2 id="post-end-related-label" className="post-end-related-title">
            Keep reading
          </h2>
          <div className="post-end-related-grid">
            {related.map((other) => (
              <Link key={other.slug} href={`/blog/${other.slug}`} className="post-end-card">
                <PostCover post={other} className="post-end-card-cover" />
                <span className="post-end-card-date">{formatCardDate(other.frontmatter.date)}</span>
                <span className="post-end-card-title">{other.frontmatter.title}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </footer>
  );
}
