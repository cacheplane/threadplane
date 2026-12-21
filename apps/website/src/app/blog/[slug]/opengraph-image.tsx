import { ImageResponse } from 'next/og';
import { getAllPosts, getPostBySlug } from '../../../lib/blog';
import { getAuthor } from '../../../lib/blog-authors';
import { loadCardFonts } from '../../og-font';
import { CARD } from '../../card/tokens';
import { Rail, Wordmark } from '../../card/chrome';
import { authorPhotoDataUri } from '../../card/authors';
import { CardByline } from '../../card/byline';
import { coverDataUri, coverFor } from '../../../lib/blog-covers';

export const runtime = 'nodejs';
export const alt = 'Threadplane blog post';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

interface Params {
  params: Promise<{ slug: string }>;
}

/**
 * Prerenders one card per published post at build time. Mirrors the
 * `generateStaticParams` in this segment's `page.tsx`, so drafts are excluded.
 *
 * This is load-bearing beyond the obvious caching win. Satori rejects some
 * markup at render time (a div with multiple children and no explicit
 * `display`, for one) and a request-time route turns that into a production
 * 500 on every post — which is exactly how the byline below shipped broken.
 * Prerendering promotes that whole class of mistake into a build failure.
 * It also keeps the MDX read and the Google Fonts round-trips on the build,
 * where `resolveWebsiteDir()` is known to resolve, rather than per request.
 */
export function generateStaticParams() {
  return getAllPosts().map((p) => ({ slug: p.slug }));
}

export default async function og({ params }: Params) {
  const { slug } = await params;
  const post = getPostBySlug(slug);

  if (!post || post.frontmatter.draft) {
    // No `fonts` option at all: next/og falls back to its bundled Noto Sans.
    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: CARD.ground,
            color: CARD.ink,
            fontSize: 64,
          }}
        >
          Threadplane
        </div>
      ),
      size,
    );
  }

  const fonts = await loadCardFonts({ mono: true });
  const author = getAuthor(post.frontmatter.author);
  const photo = await authorPhotoDataUri(author.avatar);
  const cover = coverDataUri(coverFor(post, getAllPosts({ includeDrafts: true }).reverse()));

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 64,
          background: CARD.ground,
          color: CARD.ink,
          fontFamily: 'Archivo, sans-serif',
        }}
      >
        <Rail text="THREADPLANE BLOG" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 48 }}>
          <div
            style={{
              flex: 1,
              fontFamily: 'Archivo Black, sans-serif',
              fontSize: 52,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: CARD.ink,
            }}
          >
            {post.frontmatter.title}
          </div>
          {/* The post's generated cover (lib/blog-covers.ts), the same art as its cards. */}
          <img src={cover} width={400} height={210} alt="" style={{ borderRadius: 20 }} />
        </div>
        {/*
          Satori requires an explicit `display` on any div with more than one
          child node, and throws otherwise. This row has two (the byline and
          the wordmark), and `CardByline` has two more (the author's photo
          and the text), so every `display: flex` is load-bearing — their
          absence is what once 500ed every post's card.
        */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <CardByline name={author.name} date={post.frontmatter.date} photo={photo} />
          <Wordmark size={30} />
        </div>
      </div>
    ),
    {
      ...size,
      fonts,
    },
  );
}
