import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApiCode, packApiCode } from './ApiCode';
import { ApiCodeLines, type ApiCodeSegment } from './ApiCodeLines';

afterEach(cleanup);

it('preserves exact excerpt text while splitting highlighted type links across tokens', async () => {
  const code = await ApiCode({
    tokens: [
      { kind: 'Content', text: 'export type Result = ' },
      { kind: 'Reference', text: 'Message', href: '/docs/api/core/Message' },
      { kind: 'Content', text: ' | undefined;\n' },
    ],
  });
  const { container } = render(code);
  expect(container.querySelector('code')?.textContent).toBe(
    'export type Result = Message | undefined;\n'
  );
  expect(
    screen.getByRole('link', { name: 'Message' }).getAttribute('href')
  ).toBe('/docs/api/core/Message');
  expect(container.querySelector('span[style]')).toBeTruthy();
});

const segments: ApiCodeSegment[][] = [
  [
    { style: '#BB9AF7', text: 'export' },
    { style: null, text: ' ' },
    { style: '#C0CAF5', text: 'Message', href: '/docs/api/core/Message' },
    { style: '#89DDFF', text: '<' },
    { style: '#C0CAF5', text: 'Part', href: '/docs/api/core/Part' },
    { style: '#89DDFF', text: '> & "x"' },
  ],
  [],
  [{ style: '#C0CAF5', text: 'Message', href: '/docs/api/core/Message' }],
];

it('sends a declaration as its text, colours and links, each written once', () => {
  expect(packApiCode(segments)).toEqual({
    styles: ['#BB9AF7', '#C0CAF5', '#89DDFF'],
    text: 'export Message<Part> & "x"\n\nMessage',
    runs: 'b6ac7dc4d7  c7',
    hrefs: ['/docs/api/core/Message', '/docs/api/core/Part'],
    links: '2:0 4:1 6:0',
  });
});

it('builds the same elements from the packed declaration as from its tokens', () => {
  const packed = packApiCode(segments);
  if (!packed) throw new Error('declaration was not packed');
  const fromPacked = renderToStaticMarkup(<ApiCodeLines {...packed} />);
  expect(fromPacked).toBe(
    renderToStaticMarkup(<ApiCodeLines lines={segments} />)
  );
  expect(fromPacked).toBe(
    '<span class="api-reference-highlight" style="--api-token-color:#BB9AF7">export</span>' +
      '<span class="api-reference-highlight"> </span>' +
      '<a href="/docs/api/core/Message"><span class="api-reference-highlight" style="--api-token-color:#C0CAF5">Message</span></a>' +
      '<span class="api-reference-highlight" style="--api-token-color:#89DDFF">&lt;</span>' +
      '<a href="/docs/api/core/Part"><span class="api-reference-highlight" style="--api-token-color:#C0CAF5">Part</span></a>' +
      '<span class="api-reference-highlight" style="--api-token-color:#89DDFF">&gt; &amp; &quot;x&quot;</span>' +
      '\n\n' +
      '<a href="/docs/api/core/Message"><span class="api-reference-highlight" style="--api-token-color:#C0CAF5">Message</span></a>'
  );
});

it('falls back to plain tokens when a declaration cannot be packed', () => {
  const many = [
    Array.from({ length: 60 }, (_, index) => ({
      style: `#${index.toString(16).padStart(6, '0')}`,
      text: 'x',
    })),
  ];
  expect(packApiCode(many)).toBeNull();
  expect(renderToStaticMarkup(<ApiCodeLines lines={many} />)).toContain(
    '--api-token-color:#00003b'
  );
});
