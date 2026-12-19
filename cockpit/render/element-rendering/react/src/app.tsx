// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout, PlaybackControls, SamplePicker } from '../../../../shared/react-example';
import { useEffect, useSyncExternalStore } from 'react';
import type { RenderStateSnapshot } from '@threadplane/content/render-state';
import { useAgent } from '@threadplane/react';
import { RenderSpec } from '@threadplane/react/render';
import type { Playback } from './playback';
import { localRegistry } from './views';

export function ElementRenderingDemo({
  playback,
  renderState,
  onShowDetailChange,
  samples,
  onReady,
}: {
  readonly playback: Playback;
  readonly renderState: {
    readonly getSnapshot: () => RenderStateSnapshot;
    readonly subscribe: (notify: () => void) => () => void;
  };
  readonly onShowDetailChange: (value: boolean) => void;
  readonly samples: readonly string[];
  readonly onReady: () => void;
}) {
  const renderSnapshot = useAgent(renderState);
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
    playback.getSnapshot
  );
  useEffect(onReady, [onReady]);
  return (
    <ExampleLayout
      example="render/element-rendering"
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
        <h1>Element Rendering</h1>
        <SamplePicker samples={samples} selected={state.selected} onSelect={playback.select} />
      </header>
      <p>
        Render ordered children and nested views. Choose whether the native
        renderer shows the conditional detail.
      </p>
      <section aria-label="Visibility controls" className="controls">
        <label className="visibility-toggle">
          <input
            type="checkbox"
            checked={renderSnapshot.showDetail === true}
            onChange={(event) => onShowDetailChange(event.target.checked)}
          />
          Show detail
        </label>
        <p>
          Your choice survives playback and sample changes. Reloading shows
          detail.
        </p>
      </section>
      <section aria-label="Render output">
        <h2>Render output</h2>
        {state.spec ? (
          <RenderSpec
            spec={state.spec}
            registry={localRegistry}
            state={renderSnapshot}
            loading={state.position < state.total}
          />
        ) : (
          <p className="empty">Play a sample to see its view.</p>
        )}
      </section>
    </ExampleLayout>
  );
}
