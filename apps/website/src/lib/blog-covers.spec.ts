// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getAllPosts, type Post } from './blog';
import { coverFor, coverDataUri, renderCoverSvg, COVER_MOTIFS, COVER_TONES } from './blog-covers';

function fakePost(slug: string, date: string, cover?: string): Post {
  return {
    slug,
    date,
    filename: `${date}-${slug}.mdx`,
    content: '',
    frontmatter: { title: slug, description: slug, date, author: 'brian', ...(cover ? { cover } : {}) },
  };
}

const archive = Array.from({ length: 24 }, (_, i) =>
  fakePost(`post-${i}`, `2026-01-${String(i + 1).padStart(2, '0')}`),
);

describe('coverFor', () => {
  it('uses the cover named in frontmatter', () => {
    const post = fakePost('flagship', '2026-02-01', 'records');
    expect(coverFor(post, [...archive, post]).motif).toBe('records');
  });

  it('gives neighbouring posts in the real archive different covers', () => {
    const newestFirst = getAllPosts({ includeDrafts: true });
    const oldestFirst = [...newestFirst].reverse();
    const covers = newestFirst.map((p) => coverFor(p, oldestFirst));
    for (let i = 1; i < covers.length; i++) {
      const same = covers[i].motif === covers[i - 1].motif && covers[i].tone === covers[i - 1].tone;
      expect(same, `${newestFirst[i - 1].slug} and ${newestFirst[i].slug}`).toBe(false);
    }
  });

  it('gives 18 posts in a row 18 different covers', () => {
    const keys = archive.slice(0, 18).map((p) => {
      const c = coverFor(p, archive);
      return `${c.motif}/${c.tone}`;
    });
    expect(new Set(keys).size).toBe(COVER_MOTIFS.length * COVER_TONES.length);
  });

  it('does not change older covers when a newer post is added', () => {
    const newer = fakePost('newer', '2026-03-01');
    for (const post of archive) {
      expect(coverFor(post, [...archive, newer])).toEqual(coverFor(post, archive));
    }
  });

  it('gives a post outside the archive a stable cover', () => {
    const stray = fakePost('stray', '2026-04-01');
    expect(coverFor(stray, archive)).toEqual(coverFor(stray, archive));
  });

  it('names the post when its frontmatter cover is unknown', () => {
    const post = fakePost('broken', '2026-02-01', 'nope');
    expect(() => coverFor(post, [post])).toThrow(/broken.*nope/);
  });
});

describe('renderCoverSvg', () => {
  it.each(COVER_MOTIFS.flatMap((motif) => COVER_TONES.map((tone) => [motif, tone] as const)))(
    'draws %s in %s as a self-contained SVG',
    (motif, tone) => {
      const svg = renderCoverSvg({ motif, tone });
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('viewBox="0 0 600 315"');
      expect(svg).not.toMatch(/<script|href=|url\(/i);
      expect(svg.match(/<(rect|path|circle|line)\b/g)?.length ?? 0).toBeGreaterThan(4);
    },
  );

  it('encodes a data URI for image tags', () => {
    expect(coverDataUri({ motif: 'records', tone: 'navy' })).toMatch(/^data:image\/svg\+xml;utf8,%3Csvg/);
  });
});
