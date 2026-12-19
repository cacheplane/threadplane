// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout, PlaybackControls, SamplePicker } from '../../../../shared/react-example';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { RenderSpec } from '@threadplane/react/render';
import type { Playback } from './playback';
import { localRegistry, withoutBadgeRegistry, FallbackBadge } from './views';

export function RegistryDemo({
  playback,
  samples,
  onReady,
}: {
  readonly playback: Playback;
  readonly samples: readonly string[];
  readonly onReady: () => void;
}) {
  const [mode, setMode] = useState('registered');
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
    playback.getSnapshot
  );
  useEffect(onReady, [onReady]);
  return (
    <ExampleLayout
      example="render/registry"
      kind="render"
      className="spec-demo"
      inspector={
        <section aria-label="Streaming JSON" className="streaming-json">
          <h2>Streaming JSON</h2>
          {!state.rawJson && (
            <p className="empty">Play a sample to see its JSON.</p>
          )}
          <pre>{state.rawJson}</pre>
        </section>
      }
      transport={<PlaybackControls playback={playback} state={state} />}
    >
      <header>
        <h1>Component Registry</h1>
        <SamplePicker samples={samples} selected={state.selected} onSelect={playback.select} />
      </header>
      <p>
        Choose how the registry handles Badge elements. The native renderer can
        display a registered view, omit it, or use an authored fallback.
      </p>
      <section aria-label="Registry controls" className="controls">
        <label>
          Badge display
          <select className="ex-select"
            value={mode}
            onChange={(event) => {
              const value = event.target.value;
              if (['registered', 'omitted', 'fallback'].includes(value))
                setMode(value);
            }}
          >
            <option value="registered">Registered</option>
            <option value="omitted">Omitted</option>
            <option value="fallback">Fallback</option>
          </select>
        </label>
        <p>
          Registry choice survives playback and sample changes. Reloading
          restores Registered.
        </p>
      </section>
      <section aria-label="Render output">
        <h2>Render output</h2>
        {state.spec ? (
          <RenderSpec
            spec={state.spec}
            registry={
              mode === 'registered' ? localRegistry : withoutBadgeRegistry
            }
            fallback={mode === 'fallback' ? FallbackBadge : undefined}
            loading={state.position < state.total}
          />
        ) : (
          <p className="empty">Play a sample to see its view.</p>
        )}
      </section>
    </ExampleLayout>
  );
}
