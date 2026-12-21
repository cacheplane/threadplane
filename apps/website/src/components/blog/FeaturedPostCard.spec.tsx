// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FeaturedPostCard } from './FeaturedPostCard';
import type { Post } from '../../lib/blog';

const post: Post = {
  slug: 'flagship',
  date: '2026-05-17',
  filename: '2026-05-17-flagship.mdx',
  content: '',
  frontmatter: { title: 'Flagship', description: 'A post.', date: '2026-05-17', author: 'brian', cover: 'records' },
};

describe('FeaturedPostCard', () => {
  it('shows the post cover instead of the placeholder paper', () => {
    const { container } = render(<FeaturedPostCard post={post} />);
    expect(container.querySelector('.featured-post-paper')).toBeNull();
    expect(container.querySelector('.featured-post-art svg')?.getAttribute('viewBox')).toBe('0 0 600 315');
  });
});
