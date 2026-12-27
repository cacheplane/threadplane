import {
  provideZonelessChangeDetection,
  VERSION,
  type Provider,
  type ApplicationRef,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  version,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Sun,
  Moon,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import { AngularMark, ReactMark } from './framework-marks';
import { ExampleRow, GalleryCode, type Usage } from './usage';
import { galleryDescription } from './descriptions';
import galleries from '../src/lib/docs-galleries.json';

const params = new URLSearchParams(location.search);
const frame = window.frameElement as HTMLIFrameElement | null;
const workspace = !!frame && params.has('workspace');
const compare = !frame && params.has('compare');
if (workspace) document.documentElement.dataset.workspace = '';
if (!compare) document.documentElement.dataset.single = '';

type Framework = 'angular' | 'react';
interface Entry {
  name: string;
  group: string;
}
interface GalleryProps<
  E extends Entry,
  C extends { name: string; examples: readonly E[]; providers: Provider[] }
> {
  library: keyof typeof galleries;
  initial: C;
  loadCatalog?: (name: C['name']) => Promise<C>;
  toolbar?: (
    selected: C['name'],
    change: (name: C['name']) => void
  ) => ReactNode;
  rowActions?: (example: E, framework?: Framework) => ReactNode;
  usage: (example: E, catalog: C['name'], framework?: Framework) => Usage;
  Pair: ComponentType<{
    app: ApplicationRef;
    catalog: C;
    example: E;
    theme: string;
    framework?: Framework;
    controls?: ReactNode;
    onAction: (value: string) => void;
  }>;
}

export function PreviewHeader({
  controls,
  children,
}: {
  controls?: ReactNode;
  children?: ReactNode;
}) {
  if (!controls && !children) return null;
  return (
    <div className="preview-header">
      <strong>Preview</strong>
      {children}
      {controls}
    </div>
  );
}

// The docs shell owns navigation. Observe its attributes so changing framework
// doesn't reload the frame or lose the selected example's preview state.
function readSelection() {
  const framework: Framework | undefined = compare
    ? undefined
    : frame?.dataset.framework === 'react'
    ? 'react'
    : 'angular';
  return {
    framework,
    component: frame?.dataset.component,
    catalog: frame?.dataset.catalog,
    needsOptIn: !!frame?.dataset.optIn,
  };
}
function useSelection() {
  const [selection, setSelection] = useState(readSelection);
  useEffect(() => {
    if (!frame) return;
    const observer = new MutationObserver(() => setSelection(readSelection()));
    observer.observe(frame, {
      attributes: true,
      attributeFilter: [
        'data-framework',
        'data-component',
        'data-catalog',
        'data-opt-in',
      ],
    });
    setSelection(readSelection());
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector(
          'dialog[open], [aria-modal="true"]:not(dialog, [hidden])'
        )
      )
        return;
      const search = (event.metaKey || event.ctrlKey) && event.key === 'k';
      const slash =
        workspace &&
        event.key === '/' &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            event.target.matches('input,textarea,select'))
        );
      if (!search && !slash) return;
      event.preventDefault();
      window.parent.document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', metaKey: true })
      );
    }
    document.addEventListener('keydown', shortcut);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', shortcut);
    };
  }, []);
  return selection;
}

export function Gallery<
  E extends Entry,
  C extends { name: string; examples: readonly E[]; providers: Provider[] }
>({
  library,
  initial,
  loadCatalog,
  toolbar,
  rowActions,
  usage,
  Pair,
}: GalleryProps<E, C>) {
  type Session = { catalog: C; app: ApplicationRef };
  const gallery = galleries[library];
  const { framework, component, catalog, needsOptIn } = useSelection();
  const [localCatalog, select] = useState(initial.name);
  const selected = catalog === 'Foundation' ? 'Foundation' : localCatalog;
  const [session, setSession] = useState<Session>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [revision, reset] = useState(0);
  const [dark, toggle] = useState(false);
  const [message, announce] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((value: string) => {
    clearTimeout(timer.current);
    announce(value);
    timer.current = window.setTimeout(() => announce(''), 3000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    const stylesheet = document.querySelector<HTMLLinkElement>('#dark');
    if (stylesheet) stylesheet.media = dark ? 'all' : 'not all';
  }, [dark]);
  useEffect(() => {
    if (!frame && !compare) {
      location.replace(gallery.path + location.hash);
      return;
    }
    let live = true;
    let created: Session | undefined;
    setFailed(false);
    setSession(undefined);
    async function start() {
      const catalog = loadCatalog ? await loadCatalog(selected) : initial;
      if (!live) return;
      const app = await createApplication({
        providers: [provideZonelessChangeDetection(), ...catalog.providers],
      });
      if (!live) {
        app.destroy();
        return;
      }
      created = { catalog, app };
      setSession(created);
    }
    start().catch((error) => {
      if (live) {
        console.error(error);
        setFailed(true);
      }
    });
    return () => {
      live = false;
      created?.app.destroy();
    };
  }, [selected, retry, initial, loadCatalog, gallery.path]);

  const examples =
    session?.catalog.name === selected ? session.catalog.examples : [];
  const index = Math.max(
    0,
    examples.findIndex((entry) => entry.name === component)
  );
  const current = examples[index];
  const previous = examples[index - 1];
  const next = examples[index + 1];
  const componentUrl = (name: string) =>
    gallery.path + '#' + (loadCatalog ? selected + '/' : '') + name;
  const scheme = dark ? 'Light mode' : 'Dark mode';
  const ModeIcon = dark ? Sun : Moon;
  const resetLabel = workspace ? 'Reset preview' : 'Reset examples';
  const controls = (
    <div className="tools">
      <button
        className="tool"
        aria-label={resetLabel}
        title={resetLabel}
        onClick={() => {
          reset(revision + 1);
          toast(workspace ? 'Preview reset' : 'Examples reset');
        }}
      >
        <RotateCcw size={16} />
        {!workspace && <span>Reset</span>}
      </button>
      <button
        className="tool"
        id="mode"
        aria-label={scheme}
        title={scheme}
        onClick={() => toggle(!dark)}
      >
        <ModeIcon size={17} />
      </button>
    </div>
  );
  const lastComponent = useRef(component);
  useLayoutEffect(() => {
    if (!current) return;
    if (compare)
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else if (workspace) {
      window.scrollTo(0, 0);
      if (lastComponent.current !== component) {
        if (document.hasFocus())
          document.getElementById(current.name)?.focus({ preventScroll: true });
        lastComponent.current = component;
      }
    }
  }, [current, component]);

  const isReact = framework === 'react';
  return (
    <>
      {!workspace && (
        <header>
          {toolbar?.(selected, select) ?? (
            <span className="gallery-count">
              {gallery.title} · {examples.length} components
            </span>
          )}
          {!compare && (
            <a
              className="tool expand"
              href={gallery.path}
              target="_top"
              aria-label="Open the full gallery"
              title="Open the full gallery"
            >
              <Maximize2 size={16} />
            </a>
          )}
          {controls}
        </header>
      )}
      <main>
        {needsOptIn && (
          <p role="status">
            This link uses the experimental catalog. Select Foundation to open
            it.
          </p>
        )}
        {failed ? (
          <div role="alert">
            Could not load {selected}.{' '}
            <button className="tool" onClick={() => setRetry(retry + 1)}>
              Try again
            </button>
          </div>
        ) : !session || !current ? (
          <p role="status">Loading {selected}…</p>
        ) : workspace && framework ? (
          <article
            id={current.name}
            key={selected + current.name}
            tabIndex={-1}
          >
            <div className="component-meta">
              <a
                href={
                  '/docs/' +
                  framework +
                  '/' +
                  library +
                  '/guides/component-gallery'
                }
                target="_top"
              >
                {isReact ? <ReactMark /> : <AngularMark />}
                {isReact
                  ? 'React ' + version.split('.').slice(0, 2).join('.')
                  : 'Angular ' + VERSION.major + '.' + VERSION.minor}
              </a>
              <span>/</span> {gallery.title} gallery
              {rowActions?.(current, framework)}
            </div>
            <h1>{current.name}</h1>
            <p className="component-description">
              {galleryDescription(library, current.name)}
            </p>
            <div className="preview-frame">
              <Pair
                key={revision}
                {...session}
                example={current}
                onAction={toast}
                framework={framework}
                controls={controls}
                theme={dark ? 'dark' : 'light'}
              />
            </div>
            <div className="usage">
              <GalleryCode
                framework={framework}
                usage={usage(current, selected, framework)}
              />
            </div>
            <nav className="component-links" aria-label="Adjacent components">
              {previous && (
                <a href={componentUrl(previous.name)} target="_top" rel="prev">
                  <ArrowLeft size={16} />
                  {previous.name}
                </a>
              )}
              {next && (
                <a href={componentUrl(next.name)} target="_top" rel="next">
                  {next.name}
                  <ArrowRight size={16} />
                </a>
              )}
            </nav>
          </article>
        ) : (
          <div id="list">
            {examples.map((example) => (
              <ExampleRow
                key={selected + example.name}
                name={example.name}
                framework={framework}
                href={compare ? undefined : componentUrl(example.name)}
                actions={rowActions?.(example, framework)}
                usage={() => usage(example, selected, framework)}
              >
                <Pair
                  key={revision}
                  {...session}
                  example={example}
                  framework={framework}
                  onAction={toast}
                  theme={dark ? 'dark' : 'light'}
                />
              </ExampleRow>
            ))}
          </div>
        )}
      </main>
      <div role="status" id="toast">
        {message}
      </div>
    </>
  );
}
