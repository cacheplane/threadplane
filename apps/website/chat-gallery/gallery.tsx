import { createComponent, type ApplicationRef } from '@angular/core';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight } from 'lucide-react';
import { Gallery, PreviewHeader } from '../galleries/gallery';
import { AngularExample } from './angular';
import { PreviewStateSwitcher } from './PreviewStateSwitcher';
import { ReactExample } from './react';
import { snippets } from './snippets';
import {
  apiLink,
  catalog,
  previewFor,
  previewStates,
  type Example,
  type PreviewState,
} from './examples';

interface Props {
  app: ApplicationRef;
  example: Example;
  framework?: 'angular' | 'react';
  controls?: ReactNode;
  onAction: (message: string) => void;
  theme: string;
  initial?: PreviewState;
  onState?: (s: PreviewState) => void;
}
export function Pair({
  app,
  example: { name },
  framework,
  controls,
  onAction,
  theme,
  initial,
  onState,
}: Props) {
  const states = previewStates[name];
  const [state, setState] = useState<PreviewState>(
    initial ?? states?.[0] ?? 'complete'
  );
  useLayoutEffect(() => onState?.(state), [onState, state]);
  const preview = useMemo(() => previewFor(state), [state]);
  const host = useRef<HTMLDivElement>(null);
  const showAngular = framework !== 'react';
  useLayoutEffect(() => {
    if (!showAngular || !host.current) return;
    const ref = createComponent(AngularExample, {
      hostElement: host.current.appendChild(document.createElement('div')),
      environmentInjector: app.injector,
    });
    ref.setInput('name', name);
    ref.setInput('preview', preview);
    ref.instance.changePreview.subscribe(setState);
    ref.instance.action.subscribe((value) => onAction('Angular · ' + value));
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, name, onAction, preview, showAngular]);
  return (
    <>
      <PreviewHeader controls={controls}>
        {states && (
          <PreviewStateSwitcher
            states={states}
            state={state}
            onChange={setState}
          />
        )}
      </PreviewHeader>
      {/* Destroying the Angular view also detaches its host. Give both
          previews fresh DOM and reset their disclosures for each fixture. */}
      <div
        className="pair cells"
        key={state}
        data-preview-state={states && state}
      >
        {showAngular && (
          <div className="cell" role="group" aria-label={'Angular ' + name}>
            <div className="native angular" ref={host} />
          </div>
        )}
        {framework !== 'angular' && (
          <div className="cell" role="group" aria-label={'React ' + name}>
            <div
              className="native react"
              data-theme={name === 'A2uiMessageSurfaces' ? theme : undefined}
            >
              <ReactExample
                name={name}
                preview={preview}
                changePreview={setState}
                notify={(value) => onAction('React · ' + value)}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
function apiLinks({ name }: Example, selected?: Props['framework']) {
  return (
    <div className="references">
      {(['angular', 'react'] as const).map((framework) => {
        if (selected && selected !== framework) return null;
        const label = framework === 'angular' ? 'Angular' : 'React';
        return (
          <a
            key={framework}
            href={apiLink(name, framework)}
            target="_top"
            aria-label={label + ' ' + name + ' API'}
          >
            {label}
            {selected && ' API'}
            <ArrowUpRight size={13} />
          </a>
        );
      })}
    </div>
  );
}
const mount =
  new URL(import.meta.url).pathname.endsWith('/gallery.js') &&
  document.getElementById('app');
if (mount)
  createRoot(mount).render(
    <Gallery<Example, typeof catalog>
      library="chat"
      initial={catalog}
      Pair={Pair}
      rowActions={apiLinks}
      usage={({ name }) => snippets[name]}
    />
  );
