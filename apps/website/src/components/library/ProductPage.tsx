import Script from 'next/script';
import { getFormPolicy } from '../../lib/growth/form-policy';
import { ProductionNotes } from './ProductionNotes';
import { LibraryReport } from './LibraryReport';
import { ProductDemo, Setup } from './ProductDemo';
import '../../styles/libraries.css';
import '../../styles/product.css';

const styles = {
  a2ui: ['catalog'],
  'answer-ui': [],
  chat: [
    'chat',
    'debug',
    'threadplane',
    'catalog',
    'preview-state',
    'examples',
  ],
  render: ['render', 'examples'],
  langgraph: [],
  'ag-ui': [],
};

export type Product = keyof typeof styles;

export function ProductPage({
  slug,
  title,
  intro,
  paper,
  bundle,
  action,
  setup,
  prompt,
}: {
  slug: Product;
  title: string;
  intro: string;
  paper: 'chat' | 'overview' | 'angular' | 'render';
  bundle: string;
  action: string;
  setup: string;
  prompt: string;
}) {
  const path = '/' + bundle + '-gallery/';
  const adapter = slug === 'langgraph' || slug === 'ag-ui';
  return (
    <div className="product" data-product={slug}>
      {styles[slug].map((s) => (
        <link
          key={s}
          rel="stylesheet"
          href={path + s + '.css'}
          precedence="library"
        />
      ))}
      <Script type="module" src={path + slug + '-product.js'} />
      <header className="pd-wrap pd-header">
        <div>
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
        </div>
        <div className="pd-actions">
          <a href="#get-started">{action} →</a>
          <a href="#components">
            Browse{' '}
            {adapter
              ? 'guides'
              : slug === 'answer-ui'
              ? 'primitives'
              : 'components'}{' '}
            ↓
          </a>
        </div>
      </header>
      <ProductDemo slug={slug} part="examples" />
      <Setup slug={slug} title={setup} prompt={prompt} />
      <ProductDemo slug={slug} part="catalog" />
      <ProductionNotes slug={slug} />
      <LibraryReport paper={paper} formPolicy={getFormPolicy()} />
    </div>
  );
}
