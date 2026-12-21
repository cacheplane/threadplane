// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PostEnd } from './PostEnd';
import { getPostBySlug, type Post } from '../../lib/blog';

const traces = getPostBySlug('traces-vs-raw-message-history') as Post;

describe('PostEnd', () => {
  it('renders the author bio, the tags and three related posts', () => {
    render(<PostEnd post={traces} />);
    const author = screen.getByRole('region', { name: 'About the author' });
    expect(within(author).getByText('Brian Love')).toBeTruthy();
    expect(within(author).getByText(/Agentic software architect/)).toBeTruthy();
    const photo = author.querySelector('img');
    expect(photo?.getAttribute('src')).toBe('/authors/brian-love.jpg');
    expect(photo?.getAttribute('alt')).toBe('');
    expect(photo?.getAttribute('width')).toBe('56');
    expect(author.querySelector('.post-end-monogram')).toBeNull();
    expect(within(author).getByRole('link', { name: 'GitHub' }).getAttribute('href')).toBe('https://github.com/blove');
    expect(screen.getByRole('link', { name: 'observability' }).getAttribute('href')).toBe('/blog?tag=observability');
    const keepReading = screen.getByRole('region', { name: 'Keep reading' });
    const cards = within(keepReading).getAllByRole('link');
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.getAttribute('href')).not.toBe('/blog/traces-vs-raw-message-history');
      expect(card.querySelector('svg')).not.toBeNull();
    }
  });

  it('shows the next step only when frontmatter names one', () => {
    const { container, unmount } = render(<PostEnd post={traces} />);
    expect(container.querySelector('.post-end-next')).toBeNull();
    unmount();
    const withNext: Post = {
      ...traces,
      frontmatter: { ...traces.frontmatter, next: { label: 'Try the chat example', href: '/docs/react' } },
    };
    render(<PostEnd post={withNext} />);
    expect(screen.getByRole('link', { name: /Try the chat example/ }).getAttribute('href')).toBe('/docs/react');
  });

  it('shows an author without a bio by name only', () => {
    const byTeam: Post = { ...traces, frontmatter: { ...traces.frontmatter, author: 'threadplane' } };
    render(<PostEnd post={byTeam} />);
    const author = screen.getByRole('region', { name: 'About the author' });
    expect(within(author).getByText('Threadplane')).toBeTruthy();
    expect(author.querySelector('.post-end-bio')).toBeNull();
    expect(within(author).queryAllByRole('link')).toHaveLength(0);
    // No photo on the record: the initials stand in.
    expect(author.querySelector('img')).toBeNull();
    expect(within(author).getByText('T')).toBeTruthy();
  });

  it('omits the tag row for a post without tags', () => {
    const untagged: Post = { ...traces, frontmatter: { ...traces.frontmatter, tags: undefined } };
    const { container } = render(<PostEnd post={untagged} />);
    expect(container.querySelector('.tag-chips')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Keep reading' })).getAllByRole('link')).toHaveLength(3);
  });
});
