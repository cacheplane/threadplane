import { createRoot } from 'react-dom/client';
import { Gallery } from '../galleries/gallery';
import { basic, Pair, type Catalog } from './renderers';
import type { Example } from './examples';

let foundationStyles: Promise<void> | undefined;
export async function loadCatalog(name: Catalog['name']) {
  if (name === 'Basic') return basic;
  const [{ foundation }] = await Promise.all([
    import('./foundation'),
    (foundationStyles ??= new Promise<void>((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/a2ui-gallery/foundation.css';
      link.onload = () => resolve();
      link.onerror = () => {
        foundationStyles = undefined;
        link.remove();
        reject(new Error('Unable to load Foundation styles'));
      };
      document.head.append(link);
    })),
  ]);
  return foundation;
}

export function usage(
  { frame }: Example,
  catalog: Catalog['name'],
  framework?: 'angular' | 'react'
) {
  const id = frame.createSurface.surfaceId;
  const experimental = catalog === 'Foundation';
  const customIcons = frame.createSurface.components?.flatMap((component) =>
    Object.values(component).filter(
      (value) => typeof value === 'string' && value.startsWith('custom:')
    )
  );
  let hint = experimental
    ? 'Enable experimentalFoundation() and apply this message to its configured runtime.'
    : 'Apply this message to your runtime before rendering the surface.';
  if (experimental && customIcons?.length) {
    const angular = 'SVG paths with FOUNDATION_ICONS in Angular';
    const react = 'React elements with FoundationIcons.Provider in React';
    const target =
      framework === 'angular'
        ? angular
        : framework === 'react'
        ? react
        : angular + ' or to ' + react;
    hint += ` Map ${customIcons.join(', ')} to ${target}.`;
  }
  return {
    angular: `<a2ui-surface
  [runtime]="runtime"
  surfaceId="${id}"${experimental ? '\n  [catalogs]="extension.catalogs"' : ''}
/>`,
    react: `<A2uiSurface
  runtime={runtime}
  surfaceId="${id}"${experimental ? '\n  catalogs={extension.catalogs}' : ''}
/>`,
    json: { value: frame, hint },
  };
}

const mount =
  new URL(import.meta.url).pathname.endsWith('/gallery.js') &&
  document.getElementById('app');
if (mount)
  createRoot(mount).render(
    <Gallery<Example, Catalog>
      library="a2ui"
      initial={basic}
      loadCatalog={loadCatalog}
      Pair={Pair}
      toolbar={(selected, change) => (
        <div className="tabs" role="group" aria-label="Choose catalog">
          <button
            aria-pressed={selected === 'Basic'}
            onClick={() => change('Basic')}
          >
            Basic <span>{basic.examples.length}</span>
          </button>
          <button
            aria-pressed={selected === 'Foundation'}
            onClick={() => change('Foundation')}
          >
            Foundation <span>26</span>
            <span className="exp">Experimental</span>
          </button>
        </div>
      )}
      usage={usage}
    />
  );
