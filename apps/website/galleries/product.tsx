import {
  useEffect,
  useState,
  useRef,
  createContext,
  useContext,
  type ReactNode,
  type CSSProperties,
} from 'react';
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Copy,
  Check,
  Pause,
  Play,
  Code2,
} from 'lucide-react';
import { registerPreview } from './landing';
import { AngularMark, ReactMark } from './framework-marks';
import galleries from '../src/lib/docs-galleries.json';

type Framework = 'angular' | 'react';
const Settings = createContext<{
  framework: Framework;
  change: (id: Framework) => void;
}>({ framework: 'angular', change: () => undefined });
export function useFramework() {
  return useContext(Settings).framework;
}
export function product(
  slug: string,
  Examples: () => ReactNode,
  Catalog: () => ReactNode
) {
  registerPreview('tp-' + slug + '-product', (host) => (
    <Settings.Provider
      value={{
        framework: host.dataset.framework === 'react' ? 'react' : 'angular',
        change: (detail) =>
          host.dispatchEvent(new CustomEvent('framework', { detail })),
      }}
    >
      {host.dataset.part === 'catalog' ? <Catalog /> : <Examples />}
    </Settings.Provider>
  ));
}
export function FrameworkSwitch() {
  const { framework, change } = useContext(Settings);
  return (
    <div className="pd-switch" role="group" aria-label="Framework">
      {(['angular', 'react'] as const).map((id) => (
        <button
          key={id}
          onClick={() => change(id)}
          aria-pressed={id === framework}
        >
          {id === 'angular' ? (
            <>
              <AngularMark />
              Angular
            </>
          ) : (
            <>
              <ReactMark />
              React
            </>
          )}
        </button>
      ))}
    </div>
  );
}
export function Switch({
  names,
  index,
  onChange,
}: {
  names: string[];
  index: number;
  onChange: (i: number) => void;
}) {
  return (
    <div className="pd-switch">
      {names.map((n, i) => (
        <button key={n} aria-pressed={i === index} onClick={() => onChange(i)}>
          {n === 'angular' ? 'Angular' : n === 'react' ? 'React' : n}
        </button>
      ))}
    </div>
  );
}
export function format(x: unknown, d = 0): string {
  // Respect toJSON and omit undefined object properties before formatting.
  if (d === 0) x = JSON.parse(JSON.stringify(x) ?? 'null');
  const s = (JSON.stringify(x) ?? '').replace(
    /("(?:\\.|[^"\\])*")|([,:])/g,
    (_, str, mark) => str || mark + ' '
  );
  if (!x || typeof x !== 'object' || s.length + d * 2 < 56) return s;
  const array = Array.isArray(x),
    pad = '  '.repeat(d);
  return (
    (array ? '[' : '{') +
    '\n' +
    Object.entries(x)
      .map(
        ([k, v]) =>
          pad +
          '  ' +
          (array ? '' : JSON.stringify(k) + ': ') +
          format(v, d + 1)
      )
      .join(',\n') +
    '\n' +
    pad +
    (array ? ']' : '}')
  );
}
export type Sources = Record<string, string>;
export function Code({
  sources,
  limit = 22,
}: {
  sources: Sources;
  limit?: number;
}) {
  const [tab, setTab] = useState(0),
    [expanded, expand] = useState(false),
    [copied, copy] = useState(false);
  const names = Object.keys(sources),
    active = names[tab] ?? names[0],
    text = sources[active],
    long = text.split('\n').length > limit;
  const pre = useRef<HTMLPreElement>(null);
  return (
    <div className="pd-code">
      <div className="pd-line">
        <Switch
          names={names}
          index={names.indexOf(active)}
          onChange={(i) => {
            setTab(i);
            expand(false);
          }}
        />
        <button
          className="pd-copy"
          aria-label="Copy code"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              copy(true);
              setTimeout(() => copy(false), 1600);
            } catch {
              if (pre.current) {
                expand(true);
                getSelection()?.selectAllChildren(pre.current);
              }
            }
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        ref={pre}
        className={long && !expanded ? 'pd-short' : ''}
        style={{ '--lines': limit } as CSSProperties}
      >
        <code>
          {text
            .split(
              /("(?:\\.|[^"\\])*"|'[^'\n]*'|<\/?[\w-]+|\b(?:async|await|new|true|false|null|return|import|from|const|class|function|readonly|\d+)\b)/g
            )
            .map((v, i) =>
              i % 2 ? (
                <span
                  key={i}
                  className={
                    v.startsWith('<')
                      ? 'pd-tag'
                      : /^["']/.test(v)
                      ? 'pd-string'
                      : 'pd-key'
                  }
                >
                  {v}
                </span>
              ) : (
                v
              )
            )}
        </code>
      </pre>
      {long && (
        <button
          className="pd-more"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? 'Show less ↑' : 'Show full source ↓'}
        </button>
      )}
    </div>
  );
}
export function Pair({
  children,
  sources,
  limit,
}: {
  children: ReactNode;
  sources: Sources;
  limit?: number;
}) {
  return (
    <div className="pd-pair">
      <div className="pd-stage">
        <div className="pd-view preview-frame">{children}</div>
      </div>
      <Code sources={sources} limit={limit} />
    </div>
  );
}
export function Hero({
  names,
  children,
  rotate = true,
  framework = true,
  duration = 9500,
}: {
  names: string[];
  children: (index: number, paused: boolean) => ReactNode;
  rotate?: boolean;
  framework?: boolean;
  duration?: number | ((i: number) => number);
}) {
  const [index, set] = useState(0),
    [paused, pause] = useState(
      () =>
        !rotate ||
        !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
  const delay = typeof duration === 'number' ? duration : duration(index);
  const root = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(true);
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => show(e.isIntersecting));
    if (root.current) obs.observe(root.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (paused || !visible || !rotate) return;
    const timer = setTimeout(() => set((index + 1) % names.length), delay);
    return () => clearTimeout(timer);
  }, [index, paused, visible, rotate, delay, names.length]);
  function select(i: number) {
    set((i + names.length) % names.length);
    pause(true);
  }
  return (
    <section ref={root} className="pd-wrap pd-hero">
      <div className="pd-bar">
        <div className="pd-pick" role="group" aria-label="Examples">
          {names.map((n, i) => (
            <button
              key={n}
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              {n}
              {rotate && !paused && index === i && (
                <span
                  style={{
                    animationDuration: delay + 'ms',
                    animationPlayState:
                      paused || !visible ? 'paused' : 'running',
                  }}
                />
              )}
            </button>
          ))}
        </div>
        {framework && <FrameworkSwitch />}
        {rotate && (
          <div className="pd-nav">
            <span>
              {String(index + 1).padStart(2, '0')} /{' '}
              {String(names.length).padStart(2, '0')}
            </span>
            <button
              aria-label="Previous example"
              onClick={() => select(index - 1)}
            >
              <ArrowLeft />
            </button>
            <button
              aria-label={paused ? 'Play' : 'Pause'}
              onClick={() => pause(!paused)}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            <button aria-label="Next example" onClick={() => select(index + 1)}>
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      <div
        className="pd-deck"
        onFocus={() => pause(true)}
        onPointerDown={() => pause(true)}
      >
        <div key={index}>{children(index, paused || !visible)}</div>
      </div>
    </section>
  );
}
export function Feature({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="pd-band">
      <div className="pd-wrap">
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}
export function Examples({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="pd-wrap pd-examples-list">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Example({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="pd-example">
      <h3>{title}</h3>
      {children}
    </article>
  );
}
export interface Entry {
  name: string;
  group: string;
}
function Tile({
  name,
  href,
  children,
  sources,
}: {
  name: string;
  href?: string;
  children: ReactNode;
  sources: () => Sources;
}) {
  const [open, set] = useState(false),
    [ready, load] = useState(false);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          load(true);
          obs.disconnect();
        }
      },
      { rootMargin: '420px' }
    );
    if (root.current) obs.observe(root.current);
    return () => obs.disconnect();
  }, []);
  return (
    <article ref={root} className={'pd-tile' + (open ? ' pd-open' : '')}>
      <div className="pd-line">
        <h3>
          {href ? (
            <a href={href}>
              {name} <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          ) : (
            name
          )}
        </h3>
        <button
          aria-label={(open ? 'Close code for ' : 'View code for ') + name}
          aria-expanded={open}
          onClick={() => set(!open)}
        >
          <Code2 size={16} />
          {open ? 'Close code' : 'View code'}
        </button>
      </div>
      <div className="pd-view preview-frame">{(ready || open) && children}</div>
      {open && <Code sources={sources()} />}
    </article>
  );
}
export function Gallery<T extends Entry>({
  items,
  library,
  catalog,
  render,
  code,
  title = 'Component gallery',
  options,
  framework = true,
}: {
  items: readonly T[];
  library?: keyof typeof galleries;
  catalog?: string;
  render: (item: T) => ReactNode;
  code: (item: T) => Sources;
  title?: string;
  options?: ReactNode;
  framework?: boolean;
}) {
  const [group, setGroup] = useState('All'),
    [text, search] = useState(''),
    [epoch, reset] = useState(0);
  const groups = ['All', ...new Set(items.map((e) => e.group))];
  const path =
    library && galleries[library].path + '#' + (catalog ? catalog + '/' : '');
  const shown = items.filter(
    (e) =>
      (group === 'All' || group === e.group) &&
      e.name.toLowerCase().includes(text.trim().toLowerCase())
  );
  return (
    <section className="pd-wrap">
      <div className="pd-line">
        <h2>
          {title}
          <span className="pd-total" aria-live="polite">
            {shown.length === items.length
              ? items.length
              : shown.length + ' / ' + items.length}
          </span>
        </h2>
        {options}
        {framework && <FrameworkSwitch />}
      </div>
      <div className="pd-bar pd-filter">
        <div className="pd-pick" role="group" aria-label="Filter by category">
          {groups.map((g) => (
            <button
              key={g}
              aria-pressed={g === group}
              onClick={() => {
                setGroup(g);
              }}
            >
              {g}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label={'Search ' + title}
          placeholder={framework ? 'Find a component' : 'Find a primitive'}
          value={text}
          onChange={(e) => {
            search(e.target.value);
          }}
        />
        <button
          onClick={() => {
            reset(epoch + 1);
            setGroup('All');
            search('');
          }}
        >
          Reset
        </button>
      </div>
      <div className="pd-grid" key={epoch}>
        {shown.map((e) => (
          <Tile
            key={e.name}
            name={e.name}
            href={path && path + e.name}
            sources={() => code(e)}
          >
            {render(e)}
          </Tile>
        ))}
      </div>
      {!shown.length && (
        <p role="status">No matches. Try another name or reset the filters.</p>
      )}
    </section>
  );
}
export function Guides({
  slug,
  entries,
}: {
  slug: string;
  entries: string[][];
}) {
  const fw = useFramework();
  return (
    <section className="pd-wrap">
      <div className="pd-line">
        <h2>{slug === 'ag-ui' ? 'AG-UI' : 'LangGraph'} guides</h2>
        <FrameworkSwitch />
      </div>
      <div className="pd-grid">
        {entries.map(([title, path, code, description]) => (
          <a
            className="pd-tile"
            key={path}
            href={'/docs/' + fw + '/' + slug + '/guides/' + path}
          >
            <h3>
              {title}
              <ArrowUpRight size={19} aria-hidden="true" />
            </h3>
            {description && <p>{description}</p>}
            <code>{code}</code>
          </a>
        ))}
      </div>
    </section>
  );
}
