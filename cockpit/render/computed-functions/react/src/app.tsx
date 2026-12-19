// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout, PlaybackControls, SamplePicker } from '../../../../shared/react-example';
import { useEffect, useSyncExternalStore } from 'react';
import { RenderSpec } from '@threadplane/react/render';
import type { Playback } from './playback';
import { localRegistry } from './views';
import { localFunctions } from './functions';

export function ComputedDemo({
  playback,
  samples,
  onReady,
}: {
  readonly playback: Playback;
  readonly samples: readonly string[];
  readonly onReady: () => void;
}) {
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
    playback.getSnapshot
  );
  useEffect(onReady, [onReady]);
  return (
    <ExampleLayout
      example="render/computed-functions"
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
        <h1>Computed Functions</h1>
        <SamplePicker samples={samples} selected={state.selected} onSelect={playback.select} />
      </header>
      <p>
        Watch three local samples transform text, multiply numbers and format
        dates. Calculations wait for complete arguments. Dates follow your
        browser’s locale.
      </p>
      <section aria-label="Render output">
        <h2>Render output</h2>
        {state.spec ? (
          <RenderSpec
            spec={state.spec}
            registry={localRegistry}
            functions={localFunctions}
            loading={state.position < state.total}
          />
        ) : (
          <p className="empty">Play a sample to see its view.</p>
        )}
      </section>
    </ExampleLayout>
  );
}
