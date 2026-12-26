import { createComponent, type ApplicationRef } from '@angular/core';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight } from 'lucide-react';
import { Gallery } from '../galleries/gallery';
import { AngularExample } from './angular';
import { ReactExample } from './react';
import { snippets } from './snippets';
import {
  apiLink,
  catalog,
  previewFor,
  previewStates,
  symbols,
  type Example,
  type PreviewAction,
  type PreviewState,
} from './examples';

interface Props {
  app: ApplicationRef;
  example: Example;
  onAction: (message: string) => void;
  theme: string;
}
function Pair({ app, example: { name }, onAction, theme }: Props) {
  const states = previewStates[name];
  const [state, setState] = useState<PreviewState>(states?.[0] ?? 'complete');
  const preview = useMemo(() => previewFor(state), [state]);
  const picker = useRef<HTMLSelectElement>(null);
  const changePreview = useCallback((next: PreviewAction) => {
    // Retry and Stop disappear when the preview advances.
    picker.current?.focus({ preventScroll: true });
    setState(next);
  }, []);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host.current) return;
    const ref = createComponent(AngularExample, {
      hostElement: host.current,
      environmentInjector: app.injector,
    });
    ref.setInput('name', name);
    ref.setInput('preview', preview);
    ref.instance.changePreview.subscribe(changePreview);
    ref.instance.action.subscribe((value) => onAction('Angular · ' + value));
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, name, onAction, preview, changePreview]);
  return (
    <>
      {states && (
        <label className="preview-state">
          State
          <select
            ref={picker}
            aria-label={name + ' state'}
            value={state}
            onChange={(event) =>
              setState(states[event.currentTarget.selectedIndex])
            }
          >
            {states.map((option) => (
              <option key={option} value={option}>
                {option[0].toUpperCase() + option.slice(1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* Destroying the Angular view also detaches its host. Give both
          previews fresh DOM and reset their disclosures for each fixture. */}
      <div className="pair cells" key={state}>
        <div className="cell" role="group" aria-label={'Angular ' + name}>
          <div className="native angular" ref={host} />
        </div>
        <div className="cell" role="group" aria-label={'React ' + name}>
          <div
            className="native react"
            data-theme={name === 'A2uiMessageSurfaces' ? theme : undefined}
          >
            <ReactExample
              name={name}
              preview={preview}
              changePreview={changePreview}
              notify={(value) => onAction('React · ' + value)}
            />
          </div>
        </div>
      </div>
    </>
  );
}
function apiLinks({ name }: Example) {
  return (
    <div className="references">
      {(['angular', 'react'] as const).map((framework) => {
        const label = framework === 'angular' ? 'Angular' : 'React';
        return (
          <a
            key={framework}
            href={apiLink(name, framework)}
            target="_top"
            aria-label={label + ' ' + name + ' API'}
          >
            {label}
            <ArrowUpRight size={13} />
          </a>
        );
      })}
    </div>
  );
}
const mount = document.getElementById('app');
if (mount)
  createRoot(mount).render(
    <Gallery<Example, typeof catalog>
      library="chat"
      brand="Chat"
      initial={catalog}
      symbols={symbols}
      Pair={Pair}
      rowActions={apiLinks}
      usage={({ name }) => snippets[name]}
    />
  );
