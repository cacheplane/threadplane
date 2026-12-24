// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { BlogPostLayout } from './BlogPostLayout';

const headings = [
  { id: 'one', text: 'One?', level: 2 as const },
  { id: 'two', text: 'Two', level: 3 as const },
];

describe('BlogPostLayout', () => {
  it('puts the contents rail before the article when the post has headings', () => {
    const { container } = render(
      <BlogPostLayout headings={headings}>
        <p>Body</p>
      </BlogPostLayout>,
    );
    const layout = container.querySelector('.blog-post-layout') as HTMLElement;
    expect(layout.getAttribute('data-rail')).toBe('left');
    const children = [...layout.children];
    expect(children[0].matches('.blog-post-rail')).toBe(true);
    expect(children[0].querySelector('#docs-on-this-page')).not.toBeNull();
    expect(children[1].matches('.blog-post-article')).toBe(true);
    expect(children[1].querySelector('.blog-mobile-toc a[href="#two"]')).not.toBeNull();
  });

  it('renders no rail and no mobile contents without headings', () => {
    const { container } = render(
      <BlogPostLayout headings={[]}>
        <p>Body</p>
      </BlogPostLayout>,
    );
    const layout = container.querySelector('.blog-post-layout') as HTMLElement;
    expect(layout.getAttribute('data-rail')).toBe('none');
    expect(layout.querySelector('.blog-post-rail')).toBeNull();
    expect(layout.querySelector('.blog-mobile-toc')).toBeNull();
    expect(layout.querySelector('.blog-post-article p')?.textContent).toBe('Body');
  });
});
