import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MdxRenderer } from '../../../components/docs/MdxRenderer';
import { BlogPostLayout } from '../../../components/blog/BlogPostLayout';
import { leadFigureFor } from '../../../components/blog/figures/lead-figures';
import { AuthorByline } from '../../../components/blog/AuthorByline';
import { CopyLinkButton } from '../../../components/blog/CopyLinkButton';
import { PostEnd } from '../../../components/blog/PostEnd';
import Link from 'next/link';
import '../../../styles/docs.css';
import '../../../styles/docs-diagrams.css';
import '../../../styles/docs-network-diagrams.css';
import '../../../styles/editorial.css';
import '../../../styles/blog-post.css';
import '../../../styles/blog-figures.css';
import {
  getAllPosts,
  getPostBySlug,
  formatPostDate,
  readingTimeMin,
} from '../../../lib/blog';
import { getAuthor } from '../../../lib/blog-authors';
import { extractHeadings } from '../../../lib/extract-headings';
import {
  clampMetaDescription,
  createPageMetadata,
  ogImagePath,
} from '../../../lib/site-metadata';
import { getPostLastModified, publishedDate } from '../../../lib/sitemap-dates';
import { JsonLd } from '../../../components/shared/JsonLd';
import { WebsiteSignals } from '../../../components/shared/WebsiteSignals';
import { websitePageCatalog } from '../../../lib/growth/website-content';
import {
  blogPostingJsonLd,
  breadcrumbJsonLd,
} from '../../../lib/structured-data';

interface Params {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getAllPosts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post || post.frontmatter.draft) {
    return { title: 'Post not found — Threadplane' };
  }
  const author = getAuthor(post.frontmatter.author);
  const pathname = `/blog/${post.slug}`;
  const lastModified = getPostLastModified(post);
  // Undefined for an unparseable frontmatter date, which drops the article
  // block rather than shipping the bad string as `article:published_time`.
  const published = publishedDate(post);

  return createPageMetadata({
    title: `${post.frontmatter.title} — Threadplane`,
    description: clampMetaDescription(post.frontmatter.description),
    pathname,
    type: 'article',
    image: ogImagePath(post.slug, post.frontmatter.ogImage),
    article: published
      ? {
          publishedTime: published.toISOString(),
          modifiedTime: lastModified?.toISOString(),
          authors: [author.name],
          tags: post.frontmatter.tags,
        }
      : undefined,
  });
}

export default async function BlogPostPage({ params }: Params) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post || post.frontmatter.draft) notFound();
  const author = getAuthor(post.frontmatter.author);
  const minutes = readingTimeMin(post.content);
  const headings = extractHeadings(post.content);
  const LeadFigure = leadFigureFor(post.frontmatter.leadFigure, post.slug);
  const eyebrowTag = post.frontmatter.tags?.[0];
  // Same derivation `generateMetadata` uses for `article:modified_time`, and the
  // same one the sitemap uses for `<lastmod>`, so all three agree.
  const lastModified = getPostLastModified(post);
  // Undefined for an unparseable frontmatter date; the BlogPosting is dropped
  // rather than published without a `datePublished`, matching the metadata.
  const published = publishedDate(post);

  const postData = published
    ? blogPostingJsonLd({
        title: post.frontmatter.title,
        // Same clamp as the meta description so the two never diverge.
        description: clampMetaDescription(post.frontmatter.description),
        slug: post.slug,
        datePublished: published.toISOString(),
        dateModified: lastModified?.toISOString(),
        authorName: author.name,
        organizationAuthor: post.frontmatter.author === 'threadplane',
        tags: post.frontmatter.tags,
        ogImage: post.frontmatter.ogImage,
      })
    : null;

  const breadcrumbs = breadcrumbJsonLd([
    { name: 'Blog', pathname: '/blog' },
    { name: post.frontmatter.title, pathname: `/blog/${post.slug}` },
  ]);

  return (
    <article className="blog-post-page editorial-page">
      {postData ? <JsonLd data={postData} /> : null}
      <JsonLd data={breadcrumbs} />
      <WebsiteSignals catalog={websitePageCatalog(`/blog/${post.slug}`)} />
      <header className="blog-post-header">
        <Link className="blog-back-link" href="/blog">
          <span aria-hidden="true">←</span> All articles
        </Link>
        <p className="blog-post-eyebrow">
          {eyebrowTag ? (
            <>
              <Link href={`/blog?tag=${encodeURIComponent(eyebrowTag)}`}>{eyebrowTag}</Link>
              <span aria-hidden="true"> · </span>
            </>
          ) : null}
          <time dateTime={post.frontmatter.date}>{formatPostDate(post.frontmatter.date)}</time>
        </p>
        <h1 className="blog-post-h1">{post.frontmatter.title}</h1>
        <p className="blog-post-subtitle">{post.frontmatter.description}</p>
        <div className="blog-post-byline-row">
          <AuthorByline author={author} />
          <span className="blog-post-meta">{minutes} min read</span>
          <CopyLinkButton />
        </div>
      </header>
      {LeadFigure ? (
        <div className="blog-post-lead">
          <LeadFigure />
        </div>
      ) : null}
      <BlogPostLayout headings={headings}>
        <MdxRenderer source={post.content} docsPath={`/blog/${slug}`} variant="blog" />
        <PostEnd post={post} />
      </BlogPostLayout>
    </article>
  );
}
