import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ApiOutlineRail } from './ApiOutlineRail';

afterEach(cleanup);

const page = (sections: string) => (
  <div className="docs-workspace-article">
    <article
      className="api-reference-detail"
      dangerouslySetInnerHTML={{ __html: sections }}
    />
    <ApiOutlineRail />
  </div>
);

const links = () =>
  screen
    .queryAllByRole('link')
    .map((link) => [
      link.getAttribute('href'),
      link.textContent,
      link.getAttribute('data-level'),
    ]);

it('lists the page sections with members one level down', () => {
  render(
    page(
      '<section id="member-Panel-1"><h2>Declaration</h2>' +
        '<section id="remarks"><h3>Remarks</h3></section></section>' +
        '<section id="properties"><h2>Properties</h2>' +
        '<section id="member-title-2"><h3>title</h3>' +
        '<section><h4>Remarks</h4></section></section></section>'
    )
  );
  expect(links()).toEqual([
    ['#member-Panel-1', 'Declaration', null],
    ['#remarks', 'Remarks', '3'],
    ['#properties', 'Properties', null],
    ['#member-title-2', 'title', '3'],
  ]);
});

it('holds the rail frame before its entries arrive and picks up streamed sections', async () => {
  const { container } = render(page(''));
  const rail = container.querySelector('aside#docs-on-this-page');
  expect(rail?.textContent).toBe('On this page');
  expect(links()).toEqual([]);
  act(() => {
    container
      .querySelector('article')
      ?.insertAdjacentHTML(
        'beforeend',
        '<section id="methods"><h2>Methods</h2></section>'
      );
  });
  await waitFor(() => expect(links()).toEqual([['#methods', 'Methods', null]]));
});
