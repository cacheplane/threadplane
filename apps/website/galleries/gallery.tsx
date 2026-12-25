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
  useRef,
  useState,
  version,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  Search,
  Menu,
  Sun,
  Moon,
  Maximize2,
  RotateCcw,
  ChevronRight,
} from 'lucide-react';
import { AngularMark, ReactMark } from './framework-marks';
import { ExampleRow, type Usage } from './usage';
import galleries from '../src/lib/docs-galleries.json';

const embedded = new URLSearchParams(location.search).has('embed');
const drawer = window.matchMedia('(max-width: 920px)');
interface Entry {
  name: string;
  group: string;
}
interface GalleryProps<
  E extends Entry,
  C extends { name: string; examples: E[]; providers: Provider[] }
> {
  library: keyof typeof galleries;
  brand: ReactNode;
  symbols: Record<string, typeof Search>;
  initial: C;
  loadCatalog?: (name: C['name']) => Promise<C>;
  toolbar?: (
    selected: C['name'],
    change: (name: C['name']) => void
  ) => ReactNode;
  rowActions?: (example: E) => ReactNode;
  usage: (example: E, catalog: C['name']) => Usage;
  Pair: ComponentType<{
    app: ApplicationRef;
    catalog: C;
    example: E;
    theme: string;
    onAction: (value: string) => void;
  }>;
}
export function Gallery<
  E extends Entry,
  C extends { name: string; examples: E[]; providers: Provider[] }
>({
  library,
  brand,
  symbols,
  initial,
  loadCatalog,
  toolbar,
  rowActions,
  usage,
  Pair,
}: GalleryProps<E, C>) {
  type Session = { catalog: C; app: ApplicationRef };
  const [selected, select] = useState<C['name']>(initial.name);
  const [session, setSession] = useState<Session>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [revision, reset] = useState(0);
  const [menu, setMenu] = useState(false);
  const [query, search] = useState('');
  const [active, highlight] = useState(initial.examples[0].name);
  const jumpY = useRef<number | null>(null);
  function showSection(name: string) {
    const section = document.getElementById(name);
    if (!section || section.hidden) return;
    window.scrollTo(
      0,
      section.getBoundingClientRect().top +
        window.scrollY -
        parseFloat(getComputedStyle(section).scrollMarginTop)
    );
    // Several short rows can share the same clamped scroll position.
    jumpY.current = window.scrollY;
    highlight(name);
    return section;
  }

  const [dark, toggle] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const [message, announce] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((value: string) => {
    clearTimeout(timer.current);
    announce(value);
    timer.current = window.setTimeout(() => announce(''), 3000);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    []
  );
  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    const stylesheet = document.querySelector<HTMLLinkElement>('#dark');
    if (stylesheet) stylesheet.media = dark ? 'all' : 'not all';
  }, [dark]);
  useEffect(() => {
    let live = true;
    let created: Session | undefined;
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
  }, [selected, retry, initial, loadCatalog]);
  useEffect(() => {
    function closeDrawer() {
      setMenu(false);
    }
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector(
          'dialog[open], [aria-modal="true"]:not(dialog, [hidden])'
        )
      )
        return;
      if (event.key === 'Escape' && menu) {
        closeDrawer();
        trigger.current?.focus();
      }
      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            event.target.matches('input,textarea,select'))
        )
      ) {
        event.preventDefault();
        setMenu(drawer.matches);
        requestAnimationFrame(() => input.current?.focus());
      }
    }
    document.addEventListener('keydown', shortcut);
    drawer.addEventListener('change', closeDrawer);
    return () => {
      document.removeEventListener('keydown', shortcut);
      drawer.removeEventListener('change', closeDrawer);
    };
  }, [menu]);
  useEffect(() => {
    jumpY.current = null;
    const sections = [
      ...document.querySelectorAll<HTMLElement>(
        '#list > section:not([hidden])'
      ),
    ];
    function update() {
      if (jumpY.current === window.scrollY) return;
      jumpY.current = null;
      const top =
        document
          .querySelector('.shell > main > .labels')
          ?.getBoundingClientRect().bottom ||
        document.querySelector('#app > header')?.getBoundingClientRect()
          .bottom ||
        0;
      let current = sections[0];
      if (
        window.scrollY > 0 &&
        window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 1
      ) {
        current = sections[sections.length - 1];
      } else {
        for (const el of sections)
          if (el.getBoundingClientRect().top < top + 40) current = el;
      }
      if (current) highlight(current.id);
    }
    update();
    window.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [session, query]);
  useEffect(() => {
    const nav = navigation.current;
    const link = nav?.querySelector('a[aria-current]');
    if (!nav || !link) return;
    const box = link.getBoundingClientRect(),
      bounds = nav.getBoundingClientRect();
    if (box.top < bounds.top || box.bottom > bounds.bottom)
      nav.scrollTop += box.top - bounds.top - 50;
  }, [active, menu]);
  // Following a link never opts the visitor into an optional catalog.
  const [fragment, setFragment] = useState(embedded ? '' : location.hash);
  useEffect(() => {
    if (embedded) return;
    function readHash() {
      setFragment(location.hash);
      search('');
    }
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);
  const [requested, target] = loadCatalog
    ? fragment.slice(1).split('/')
    : [initial.name, fragment.slice(1)];
  useEffect(() => {
    if (
      !session ||
      requested !== selected ||
      !session.catalog.examples.some((example) => example.name === target)
    )
      return;
    const frame = requestAnimationFrame(() => showSection(target));
    return () => cancelAnimationFrame(frame);
  }, [session, selected, requested, target]);
  function address(hash: string) {
    if (embedded) return;
    history.replaceState(null, '', location.pathname + location.search + hash);
    setFragment(hash);
  }
  function change(name: C['name']) {
    if (selected === name) {
      address('');
      return;
    }
    if (requested !== name) address('');
    setSession(undefined);
    setFailed(false);
    select(name);
    search('');
    setMenu(false);
    window.scrollTo(0, 0);
  }
  const examples = session?.catalog.examples ?? [];
  const matches = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase().replaceAll(' ', ''));
  const visible = examples.filter((ex) => matches(ex.name));
  const fragmentFor = (name: string) =>
    '#' + (loadCatalog ? selected + '/' : '') + name;
  const componentUrl = (name: string) =>
    galleries[library].path + fragmentFor(name);
  const scheme = dark ? 'Light mode' : 'Dark mode';
  const ModeIcon = dark ? Sun : Moon;
  const tabs = toolbar?.(selected, change) ?? (
    <span className="gallery-count">
      {initial.name} · {examples.length} components
    </span>
  );
  return (
    <>
      <header>
        <button
          ref={trigger}
          className="tool"
          aria-label="Browse components"
          id="menu"
          aria-expanded={menu}
          aria-controls="gallery-navigation"
          onClick={() => {
            setMenu(!menu);
            if (!menu) requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <Menu size={18} />
        </button>
        {embedded ? (
          tabs
        ) : (
          <>
            <a className="logo" href="/docs" aria-label="Threadplane docs">
              <img alt="" src="/brand/mark.svg" width="22" height="22" />
              <span>Threadplane</span>
            </a>
            <a className="gallery-index" href="/docs/galleries">
              Galleries
            </a>
            <span className="context">
              <ChevronRight size={14} aria-hidden="true" />
              {brand}
            </span>
          </>
        )}
        <div className="tools">
          {embedded && (
            <a
              className="tool expand"
              href={componentUrl(active)}
              target="_top"
              aria-label="Open this component in the full gallery"
              title="Open this component in the full gallery"
            >
              <Maximize2 size={16} />
            </a>
          )}
          <button
            className="tool"
            aria-label="Reset examples"
            title="Reset examples"
            onClick={() => {
              reset(revision + 1);
              toast('Examples reset');
            }}
          >
            <RotateCcw size={16} />
            <span>Reset</span>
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
      </header>
      <div className={'shell' + (menu ? ' menu-open' : '')}>
        {menu && <div id="shade" onClick={() => setMenu(false)} />}
        <aside id="gallery-navigation">
          <label id="find">
            <Search size={16} />
            <input
              ref={input}
              type="search"
              autoComplete="off"
              aria-label="Find a component"
              placeholder="Search"
              value={query}
              onChange={(e) => {
                address('');
                search(e.target.value);
                window.scrollTo(0, 0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter')
                  navigation.current?.querySelector('a')?.click();
              }}
            />
            <kbd>/</kbd>
          </label>
          <nav ref={navigation} aria-label="Components">
            {[...new Set(visible.map((ex) => ex.group))].map((group) => (
              <div key={group}>
                <h3>{group}</h3>
                {visible
                  .filter((ex) => ex.group === group)
                  .map(({ name }) => {
                    const Icon = symbols[name];
                    return (
                      <a
                        href={componentUrl(name)}
                        key={name}
                        aria-current={active === name ? 'location' : undefined}
                        onClick={(event) => {
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          address(fragmentFor(name));
                          setMenu(false);
                          const section = showSection(name);
                          requestAnimationFrame(() =>
                            section?.focus({ preventScroll: true })
                          );
                        }}
                      >
                        <Icon size={16} strokeWidth={1.75} />
                        {name}
                      </a>
                    );
                  })}
              </div>
            ))}
          </nav>
        </aside>
        <main inert={menu}>
          {!embedded && (
            <div className="heading">
              <h1>Component gallery</h1>
              {tabs}
            </div>
          )}
          {loadCatalog &&
            requested &&
            requested !== selected &&
            requested !== initial.name && (
              <p role="status">
                This link uses the experimental catalog. Select {requested} to
                open it.
              </p>
            )}
          <div className="pair labels">
            <div>
              <AngularMark />
              <a
                href={`/docs/angular/${library}/guides/component-gallery`}
                target="_top"
              >
                Angular
              </a>{' '}
              <small>
                {VERSION.major}.{VERSION.minor}
              </small>
            </div>
            <div>
              <ReactMark />
              <a
                href={`/docs/react/${library}/guides/component-gallery`}
                target="_top"
              >
                React
              </a>{' '}
              <small>{version.split('.').slice(0, 2).join('.')}</small>
            </div>
          </div>

          {failed ? (
            <div role="alert">
              Could not load {selected}.{' '}
              <button
                className="tool"
                onClick={() => {
                  setFailed(false);
                  setRetry(retry + 1);
                }}
              >
                Try again
              </button>
            </div>
          ) : !session ? (
            <p role="status">Loading {selected}…</p>
          ) : (
            <>
              <div id="list">
                {examples.map((example) => (
                  <ExampleRow
                    key={example.name}
                    name={example.name}
                    hidden={!matches(example.name)}
                    actions={rowActions?.(example)}
                    usage={() => usage(example, selected)}
                  >
                    <Pair
                      key={revision}
                      {...session}
                      example={example}
                      onAction={toast}
                      theme={dark ? 'dark' : 'light'}
                    />
                  </ExampleRow>
                ))}
              </div>
              {!visible.length && (
                <div id="empty">
                  No matching components.{' '}
                  <button
                    className="tool"
                    id="clear"
                    onClick={() => search('')}
                  >
                    Clear search
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <div role="status" id="toast">
        {message}
      </div>
    </>
  );
}
