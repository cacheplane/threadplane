'use client';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { projectDebugValue } from './bounded-value.js';
import { useChatViewport } from '../chat/internal/use-chat-viewport.js';
import { useIsomorphicLayoutEffect } from '../chat/internal/isomorphic-layout-effect.js';
import {
  a2uiMessageReports,
  type A2uiMessageReport,
} from '../devtools/a2ui-message-reports.js';
import { DebugA2ui } from './debug-a2ui.js';
import { DebugDecisions } from './debug-decisions.js';
import { StateDiff } from './debug-state-diff.js';
import {
  createDebugPreferences,
  type DebugPreferences,
  type DebugTab,
} from './persistence.js';
import type { ChatDebugProps, DebugSelection, DebugValue } from './types.js';

const sameSelection = (a: DebugSelection, b: DebugSelection) =>
  a.contextKey === b.contextKey &&
  a.pageGeneration === b.pageGeneration &&
  a.rowKey === b.rowKey;

/** The server has no record; hydration starts from the same empty list. */
const noReports: readonly A2uiMessageReport[] = Object.freeze([]);
const serverReports = () => noReports;

/** A passive data view. Application code owns reads, selection and resource lifetime. */
export function ChatDebug(props: ChatDebugProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number>();
  const [height, setHeight] = useState<number>();
  const [percent, setPercent] = useState(0);
  const drag = useRef({ start: 0, size: 0 });
  const notify = useRef(props.onDockSizeChange);
  const preferences = useRef<
    | {
        key: string | undefined;
        owner: ReturnType<typeof createDebugPreferences>;
      }
    | undefined
  >(undefined);
  const [stored, setUi] = useState<DebugPreferences>({
    open: props.defaultOpen ?? false,
    dock: props.defaultDock ?? 'right',
    tab: props.defaultTab ?? 'state',
  });
  // An owner that passes `open` drives visibility; its request is reported
  // through `onOpenChange` and takes effect only when the owner changes `open`.
  const ui: DebugPreferences =
    props.open === undefined ? stored : { ...stored, open: props.open };
  useEffect(() => {
    if (preferences.current?.key === props.storageKey && preferences.current)
      return;
    let storage;
    try {
      storage = props.storageKey ? window.localStorage : undefined;
    } catch {
      /* Browser property access can itself be denied. */
    }
    const owner = createDebugPreferences(
      props.storageKey ?? '',
      storage,
      props.defaultOpen,
      props.defaultDock,
      props.defaultTab
    );
    preferences.current = { key: props.storageKey, owner };
    setUi(owner.restore());
  }, [props.storageKey, props.defaultOpen, props.defaultDock, props.defaultTab]);
  const bottom = ui.dock === 'bottom';
  const direction = ui.dock === 'left' ? 1 : -1;
  useChatViewport(panel, ui.open);
  useIsomorphicLayoutEffect(() => {
    notify.current = props.onDockSizeChange;
  });
  useIsomorphicLayoutEffect(() => {
    const element = panel.current;
    const win = element?.ownerDocument.defaultView;
    if (!element || !win || !ui.open) return;
    const measure = () => {
      const size = bottom ? element.offsetHeight : element.offsetWidth;
      const extent = bottom ? win.innerHeight : win.innerWidth;
      setPercent(Math.round((100 * size) / extent));
      notify.current?.(ui.dock, size);
    };
    measure();
    const observer = win.ResizeObserver && new win.ResizeObserver(measure);
    observer?.observe(element, { box: 'border-box' });
    win.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      win.removeEventListener('resize', measure);
      notify.current?.(ui.dock, 0);
    };
  }, [bottom, ui.open, ui.dock]);
  const currentSize = () =>
    (bottom ? panel.current?.offsetHeight : panel.current?.offsetWidth) ?? 0;
  const resize = (size: number) => {
    const win = panel.current?.ownerDocument.defaultView;
    if (!win) return;
    if (bottom) setHeight(Math.min(win.innerHeight * 0.6, Math.max(160, size)));
    else setWidth(Math.min(win.innerWidth * 0.5, Math.max(300, size)));
  };
  const change = (next: DebugPreferences) => {
    if (next.open !== ui.open) props.onOpenChange?.(next.open);
    setUi(next);
    preferences.current?.owner.write(next);
  };
  const close = () => {
    const ownsFocus = root.current?.contains(document.activeElement);
    change({ ...ui, open: false });
    if (ownsFocus) launcher.current?.focus();
  };
  useEffect(() => {
    if (!ui.open || props.closeOnOutsideClick === false) return;
    let active = true;
    let dismissal: ReturnType<typeof setTimeout> | undefined;
    const outside = (event: MouseEvent) => {
      if (
        dismissal === undefined &&
        root.current &&
        !event.composedPath().includes(root.current) &&
        !event
          .composedPath()
          .some(
            (node) =>
              node instanceof Element &&
              node.matches(
                'dialog, [aria-modal="true"], [role="menu"], [role="listbox"]'
              )
          )
      ) {
        // Activate the target before closing: a host layout change on pointerdown
        // can otherwise move it before the click. Outside closing never steals focus.
        const next = { ...ui, open: false };
        const owner = preferences.current?.owner;
        dismissal = setTimeout(() => {
          dismissal = undefined;
          if (!active || preferences.current?.owner !== owner) return;
          props.onOpenChange?.(false);
          setUi(next);
          owner?.write(next);
        }, 0);
      }
    };
    // Capture also observes controls that stop bubbling. A later task preserves
    // target activation; native event callbacks can run microtasks between them.
    document.addEventListener('click', outside, true);
    return () => {
      active = false;
      if (dismissal !== undefined) clearTimeout(dismissal);
      document.removeEventListener('click', outside, true);
    };
  }, [ui, props.closeOnOutsideClick]);
  const reports = useSyncExternalStore(
    a2uiMessageReports.subscribe,
    a2uiMessageReports.getSnapshot,
    serverReports
  );
  const tabs: readonly DebugTab[] = [
    props.defaultTab ?? 'state',
    props.defaultTab === 'timeline' ? 'state' : 'timeline',
    ...(props.decisions === undefined ? [] : (['decisions'] as const)),
    ...(reports.length === 0 ? [] : (['a2ui'] as const)),
  ];
  // A stored tab that is not offered (Decisions without the prop, A2UI without
  // a report) shows the first tab; rendering never rewrites the stored choice.
  const activeTab: DebugTab = tabs.includes(ui.tab) ? ui.tab : tabs[0];
  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, from: DebugTab) => {
    const at = tabs.indexOf(from);
    let tab: DebugTab;
    if (event.key === 'Home') tab = tabs[0];
    else if (event.key === 'End') tab = tabs[tabs.length - 1];
    else if (['ArrowRight', 'ArrowDown'].includes(event.key))
      tab = tabs[(at + 1) % tabs.length];
    else if (['ArrowLeft', 'ArrowUp'].includes(event.key))
      tab = tabs[(at - 1 + tabs.length) % tabs.length];
    else return;
    event.preventDefault();
    change({ ...ui, tab });
    root.current
      ?.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)
      ?.focus();
  };
  const rejected = reports.filter((report) =>
    report.findings.some(({ severity }) => severity === 'error')
  ).length;
  const tabLabels: Record<DebugTab, string> = {
    state: 'State',
    timeline: 'Timeline',
    decisions: 'Decisions',
    a2ui: rejected ? `A2UI · ${rejected}` : 'A2UI',
  };
  const page =
    props.checkpointPage?.contextKey === props.contextKey
      ? props.checkpointPage
      : undefined;
  const scope = JSON.stringify([
    props.contextKey,
    page?.pageGeneration ?? null,
  ]);
  return (
    <div
      ref={root}
      className={['tp-debug', props.className].filter(Boolean).join(' ')}
    >
      {props.launcher !== 'none' && (
        <button
          ref={launcher}
          type="button"
          aria-expanded={ui.open}
          aria-controls={`${id}-panel`}
          onClick={() => change({ ...ui, open: !ui.open })}
        >
          {ui.open ? 'Hide debug panel' : 'Open debug panel'}
        </button>
      )}
      {ui.open && (
        <section
          ref={panel}
          style={bottom ? { height } : { width }}
          id={`${id}-panel`}
          role="region"
          aria-labelledby={`${id}-title`}
          data-dock={ui.dock}
          className="tp-debug__panel"
          onKeyDown={(event) => {
            if (
              event.key === 'Escape' &&
              !event.defaultPrevented &&
              !event.nativeEvent.isComposing &&
              !(event.target as Element).closest(
                'dialog[open], [aria-modal="true"]'
              )
            ) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <div
            role="separator"
            aria-label="Resize chat debug"
            aria-orientation={bottom ? 'horizontal' : 'vertical'}
            aria-valuenow={percent}
            tabIndex={0}
            className="tp-debug__resize"
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = {
                start: bottom ? event.clientY : event.clientX,
                size: currentSize(),
              };
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId))
                return;
              const delta =
                (bottom ? event.clientY : event.clientX) - drag.current.start;
              resize(drag.current.size + direction * delta);
            }}
            onKeyDown={(event) => {
              const minus = bottom ? 'ArrowUp' : 'ArrowLeft';
              const plus = bottom ? 'ArrowDown' : 'ArrowRight';
              if (event.key !== minus && event.key !== plus) return;
              event.preventDefault();
              resize(
                currentSize() + direction * (event.key === minus ? -16 : 16)
              );
            }}
          />
          <div className="tp-debug__scroll">
            <header>
              <h2 id={`${id}-title`}>Chat debug</h2>
              <div role="group" aria-label="Debug dock">
                {(['left', 'bottom', 'right'] as const).map((dock) => (
                  <button
                    type="button"
                    key={dock}
                    title={`Dock ${dock}`}
                    aria-pressed={dock === ui.dock}
                    onClick={() => change({ ...ui, dock })}
                  >
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="2" y="3" width="16" height="14" rx="3" />
                      <path d={dock === 'bottom' ? 'M3 12h14' : dock === 'left' ? 'M8 4v12' : 'M12 4v12'} />
                    </svg>
                    <span>Dock {dock}</span>
                  </button>
                ))}
              </div>
              <button type="button" title="Close debug panel" onClick={close}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
                <span>Close debug panel</span>
              </button>
            </header>
            <div role="tablist" aria-label="Debug views">
              {tabs.map((tab) => (
                <button
                  type="button"
                  key={tab}
                  id={`${id}-${tab}`}
                  data-tab={tab}
                  role="tab"
                  tabIndex={activeTab === tab ? 0 : -1}
                  aria-selected={activeTab === tab}
                  aria-controls={`${id}-content`}
                  onKeyDown={(event) => tabKey(event, tab)}
                  onClick={() => change({ ...ui, tab })}
                >
                  {tabLabels[tab]}
                </button>
              ))}
            </div>
            {props.onRefresh && (
              <button
                className="tp-debug__refresh"
                type="button"
                disabled={props.activity?.busy}
                onClick={() => {
                  props.onRefresh?.({
                    contextKey: props.contextKey,
                    pageGeneration: page?.pageGeneration ?? null,
                  });
                }}
              >
                Refresh checkpoints
              </button>
            )}
            {props.activity?.status && (
              <p role="status">{props.activity.status}</p>
            )}
            <div
              role="tabpanel"
              id={`${id}-content`}
              aria-labelledby={`${id}-${activeTab}`}
            >
              <DebugContent
                key={scope}
                {...props}
                checkpointPage={page}
                tab={activeTab}
                reports={reports}
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function DebugContent(
  props: ChatDebugProps & {
    readonly tab: DebugTab;
    readonly reports: readonly A2uiMessageReport[];
  }
) {
  const page = props.checkpointPage;
  const selection = props.selection;
  const row =
    selection &&
    selection.contextKey === props.contextKey &&
    selection.pageGeneration === page?.pageGeneration
      ? page.rows
          .slice(0, 10)
          .find((row) => row.rowKey === selection.rowKey && row.inspectable)
      : undefined;
  const inspection =
    row &&
    props.inspection &&
    props.inspection.status !== 'idle' &&
    selection &&
    sameSelection(selection, props.inspection.selection)
      ? props.inspection
      : undefined;
  if (props.tab === 'decisions')
    return (
      <>
        <h3>Model decisions</h3>
        <DebugDecisions decisions={props.decisions ?? []} />
      </>
    );
  if (props.tab === 'a2ui') return <DebugA2ui reports={props.reports} />;
  if (props.tab === 'timeline')
    return (
      <>
        <h3>Saved checkpoint page</h3>
        {!page ? (
          <p>Checkpoint page has not been loaded.</p>
        ) : page.rows.length === 0 ? (
          <p>No saved checkpoints in this page.</p>
        ) : (
          <ol className="tp-debug__checkpoints">
            {page.rows.slice(0, 10).map((row) => (
              <li key={row.rowKey}>
                <div>
                  <span>{row.label}</span>
                  {row.createdAt && <span> — {row.createdAt}</span>}
                  {row.parentLabel && <p>Parent: {row.parentLabel}</p>}
                  {row.next && <p>Next: {row.next.join(', ')}</p>}
                </div>
                <span className="tp-debug__checkpoint-actions">
                  <button
                    type="button"
                    disabled={
                      !row.inspectable || props.activity?.busy || !props.onInspect
                    }
                    onClick={() => {
                      props.onInspect?.({
                        contextKey: props.contextKey,
                        pageGeneration: page.pageGeneration,
                        rowKey: row.rowKey,
                      });
                    }}
                  >
                    Inspect <span className="tp-debug__context">{row.label}</span>
                  </button>
                  {(
                    [
                      ['Replay', props.onReplay],
                      ['Fork', props.onFork],
                    ] as const
                  ).map(([name, request]) =>
                    request === undefined ? null : (
                      <button
                        key={name}
                        type="button"
                        disabled={!row.inspectable || props.activity?.busy}
                        onClick={() => {
                          request({
                            contextKey: props.contextKey,
                            pageGeneration: page.pageGeneration,
                            rowKey: row.rowKey,
                          });
                        }}
                      >
                        {name} <span className="tp-debug__context">{row.label}</span>
                      </button>
                    )
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
        {page && (page.truncated || page.rows.length > 10) && (
          <p>
            Checkpoint page is truncated; ordering is as supplied by the
            application.
          </p>
        )}
      </>
    );
  const current =
    props.current.contextKey === props.contextKey ? props.current : undefined;
  return (
    <>
      <h3>Current state</h3>
      {current?.status === 'ready' ? (
        <ValueView values={current.values} label="current state" />
      ) : (
        <p>
          {current?.status === 'unavailable'
            ? current.message ?? 'Current state is unavailable.'
            : 'Current state has not been observed.'}
        </p>
      )}
      {row && (
        <section
          className="tp-debug__selection"
          key={JSON.stringify(selection)}
          aria-label="Selected checkpoint"
        >
          <h3>Selected checkpoint: {row.label}</h3>
          <p>
            Row: {row.rowKey}; page: {page?.pageGeneration}
          </p>
          {inspection?.status === 'ready' ? (
            <ValueView values={inspection.values} label="checkpoint values" />
          ) : (
            <p role={inspection?.status === 'error' ? 'alert' : undefined}>
              {inspection?.status === 'loading'
                ? 'Reading selected checkpoint…'
                : inspection?.status === 'error'
                ? inspection.message
                : inspection?.status === 'unavailable'
                ? inspection.message ??
                  'Selected checkpoint values are unavailable.'
                : 'Selected checkpoint has not been inspected.'}
            </p>
          )}
          {inspection?.status === 'ready' && current?.status === 'ready' && (
            <details>
              <summary>Compare selected checkpoint with current state</summary>
              <StateDiff
                before={inspection.values}
                after={current.values}
                label="Selected checkpoint to current state"
              />
            </details>
          )}
        </section>
      )}
    </>
  );
}

function ValueView({
  values,
  label,
}: {
  readonly values: DebugValue;
  readonly label: string;
}) {
  // Equal bounded text can represent distinct source values. Keep their UI and
  // pending clipboard lifetimes separate without traversing the raw value.
  // A render-local state adjustment is discarded with abandoned React renders.
  const [lifetime, setLifetime] = useState({ values, generation: 0 });
  if (!Object.is(lifetime.values, values)) {
    setLifetime({ values, generation: lifetime.generation + 1 });
  }
  const projection = projectDebugValue(values);
  return projection.status === 'ready' ? (
    <Projection
      key={`${lifetime.generation}:${projection.text}`}
      text={projection.text}
      truncated={projection.truncated}
      label={label}
    />
  ) : (
    <p>Values are unavailable: invalid plain data.</p>
  );
}
function Projection({
  text,
  truncated,
  label,
}: {
  readonly text: string;
  readonly truncated: boolean;
  readonly label: string;
}) {
  const [feedback, setFeedback] = useState('');
  const [copying, setCopying] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const copy = async () => {
    setCopying(true);
    setFeedback('');
    try {
      await navigator.clipboard.writeText(text);
      if (mounted.current) setFeedback('Copied displayed projection.');
    } catch {
      if (mounted.current) setFeedback('Could not copy displayed projection.');
    } finally {
      if (mounted.current) setCopying(false);
    }
  };
  return (
    <div className="tp-debug__value">
      {label === 'checkpoint values' ? (
        <details>
          <summary>Displayed checkpoint values</summary>
          <pre>{text}</pre>
        </details>
      ) : (
        <pre>{text}</pre>
      )}
      {truncated && (
        <p>
          Display truncated. Copy includes only the displayed projection
          (maximum 32 KiB), not complete raw state.
        </p>
      )}
      <button
        type="button"
        disabled={copying}
        onClick={() => {
          void copy();
        }}
      >
        Copy displayed {label}
      </button>
      <p role="status">{feedback}</p>
    </div>
  );
}
