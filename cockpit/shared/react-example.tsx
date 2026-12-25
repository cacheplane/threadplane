// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this framework-neutral module.
import { exampleInfo, type ExampleKey } from '../../libs/example-layouts/src/lib/example-info';
import React, { isValidElement, useEffect, useId, useRef, useState, type ReactNode, type ComponentPropsWithoutRef } from 'react';

/** Explicit application-owned composer/status region, including nested workspaces. */
export function ExampleFooter({ children }: { readonly children: ReactNode }) {
  return <footer className="tp-example__footer">{children}</footer>;
}

/** Example chrome only; sessions, controls and rendering stay application-owned. */
export function ExampleLayout({
  children,
  className = '',
  kind = 'chat',
  footer,
  about,
  example,
  inspector,
  inspectorProgress,
  prompt,
  transport,
  ...mainProps
}: Omit<ComponentPropsWithoutRef<'main'>, 'about'> & {
  readonly kind?: 'chat' | 'render';
  readonly footer?: ReactNode;
  readonly about?: ReactNode;
  readonly example?: ExampleKey;
  readonly inspector?: ReactNode;
  readonly inspectorProgress?: string;
  readonly prompt?: ReactNode;
  readonly transport?: ReactNode;
}) {
  const { hint, panel, notice } = exampleInfo(example);
  const [collapsed, setCollapsed] = useState(false);
  const [showPanel, setShowPanel] = useState(false);
  const [hostTheme, setHostTheme] = useState<'light' | 'dark'>();
  useEffect(() => {
    const parent = window.parent;
    const theme = new URLSearchParams(window.location.search).get('theme');
    if (theme === 'light' || theme === 'dark') setHostTheme(theme);
    if (!parent || parent === window) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== parent || event.data?.type !== 'tplane:theme') return;
      const value = event.data.theme;
      if (value === 'light' || value === 'dark') setHostTheme(value);
    };
    window.addEventListener('message', receive);
    parent.postMessage({ type: 'tplane:theme-request' }, '*');
    return () => window.removeEventListener('message', receive);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const shell = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = shell.current;
    const viewport = element?.ownerDocument.defaultView?.visualViewport;
    if (!element || !viewport) return;
    const resize = () => {
      // iOS keyboards shrink the visual viewport, not dvh. Leave pinch zoom alone.
      if (viewport.scale !== 1) return;
      element.style.setProperty('--example-viewport-height', `${viewport.height}px`);
      element.style.setProperty('--example-viewport-top', `${viewport.offsetTop}px`);
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, []);
  const nodes = React.Children.toArray(children);
  const header = nodes.find((node) => isValidElement(node) && node.type === 'header');
  const headerProps = isValidElement<ComponentPropsWithoutRef<'header'>>(header)
    ? header.props : undefined;
  const [title, ...actions] = React.Children.toArray(headerProps?.children);
  const description = nodes.find(
    (node) => isValidElement<{ role?: string }>(node) && node.type === 'p' && !node.props.role
  );
  const composer = nodes.find((node) => isValidElement(node) && node.type === ExampleFooter);
  const task = kind === 'render' ? 'Output' : 'Chat';
  return (
    <main data-theme={hostTheme} {...mainProps} ref={shell} className={`tp-example tp-example--${kind} ex-shell ex-${kind} ${className}`}>
      <div className={`ex-layout${collapsed ? ' ex-collapsed' : ''}${showPanel ? ' ex-show-panel' : ''}`}>
        {headerProps && (
          <header {...headerProps} className={`ex-header ${headerProps.className ?? ''}`}>
            {title}
            <span className="ex-framework">React</span>
            {actions}
            {(description || about) && (
              <button type="button" className="ex-about" aria-label="About this example"
                aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9" /><path d="M11 11h1v5h1M12 7h.1" />
                </svg>
                <span>About</span>
              </button>
            )}
            {panel && (
              <button type="button" className="ex-toggle" aria-expanded={!collapsed}
                aria-controls={id} onClick={() => setCollapsed(value => !value)}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M14 4v16" />
                </svg>
                {panel}
              </button>
            )}
          </header>
        )}
        {panel && (
          <div className="ex-switch" role="group" aria-label="Example view">
            <button type="button" aria-controls={id + '-task'} aria-pressed={!showPanel} onClick={() => setShowPanel(false)}>{task}</button>
            <button type="button" aria-controls={id} aria-pressed={showPanel} aria-label={panel} aria-description={inspectorProgress || undefined} onClick={() => setShowPanel(true)}>
              {panel}{inspectorProgress && ' · ' + inspectorProgress}
            </button>
          </div>
        )}
        <div className="ex-body tp-example__workspace">
          <div id={id + '-task'} className="ex-task tp-example__conversation">
            {prompt ?? (!panel && hint && <p className="ex-hint">{hint}</p>)}
            {notice && <p className="ex-notice">{notice}</p>}
            <div className="tp-example__content">
              {nodes.filter(node => node !== header && node !== description && node !== composer)}
            </div>
            {footer ? <ExampleFooter>{footer}</ExampleFooter> : composer}
          </div>
          {panel && <aside id={id} className="ex-inspector" aria-label={panel}>{inspector}</aside>}
        </div>
        {transport && <div className="ex-transport">{transport}</div>}
        {(description || about) && (
          <dialog ref={dialog} closedby="any" className="ex-dialog" aria-label="About this example">
            <h2>About this example</h2>
            <button type="button" className="ex-close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
            {description}
            {hint && <><h3>Try this</h3><p>{hint}</p></>}
            {about}
            <p className="ex-framework">React</p>
          </dialog>
        )}
      </div>
    </main>
  );
}

/** Sample selection belongs to both the output and source views. */
export function SamplePicker({ samples, selected, onSelect }: {
  readonly samples: readonly string[];
  readonly selected: number;
  readonly onSelect: (index: number) => void;
}) {
  return (
    <label className="ex-sample">
      Sample
      <select className="ex-select" value={selected}
        onChange={event => onSelect(event.currentTarget.selectedIndex)}>
        {samples.map((label, index) => (
          <option key={label} value={index}>{label}</option>
        ))}
      </select>
    </label>
  );
}

/** The playback controller belongs to the demo and stays live when panes switch. */
export function PlaybackControls({ playback, state }: {
  readonly playback: {
    play(): void;
    pause(): void;
    finish(): void;
    reset(): void;
    seek(position: number): void;
    setSpeed(speed: 1 | 2 | 4): void;
  };
  readonly state: {
    readonly phase: string;
    readonly position: number;
    readonly total: number;
    readonly playing: boolean;
    readonly speed: 1 | 2 | 4;
  };
}) {
  const phase = state.phase === 'error'
    ? 'Unavailable'
    : state.phase[0].toUpperCase() + state.phase.slice(1);
  return (
    <section aria-label="Playback controls" className="playback">
      <div className="buttons">
        <button
          type="button"
          disabled={state.phase === 'error'}
          onClick={state.playing ? playback.pause : playback.play}
        >
          {state.playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          disabled={state.phase === 'error'}
          onClick={playback.finish}
        >
          Finish
        </button>
        <button type="button" onClick={playback.reset}>
          Reset
        </button>
      </div>
      <input
        aria-label="Playback position"
        type="range"
        min={0}
        max={state.total}
        step={1}
        value={state.position}
        disabled={state.phase === 'error'}
        onChange={(event) => playback.seek(Number(event.target.value))}
      />
      <p role="status">
        {phase} · <span aria-live="off">{state.position} {state.position === 1 ? 'character' : 'characters'}</span>
      </p>
      <div className="playback-speeds" role="group" aria-label="Playback speed">
        {([1, 2, 4] as const).map(speed => (
          <button key={speed} type="button" aria-pressed={state.speed === speed}
            onClick={() => playback.setSpeed(speed)}>{speed}x</button>
        ))}
      </div>
      {state.phase === 'error' && (
        <p role="alert">
          This sample could not be displayed. Choose another sample to
          continue.
        </p>
      )}
    </section>
  );
}
