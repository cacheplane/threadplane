// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout, PlaybackControls, SamplePicker } from '../../../../shared/react-example';
import { useEffect, useSyncExternalStore } from 'react';
import { useAgent } from '@threadplane/react';
import { RenderSpec } from '@threadplane/react/render';
import type { Playback } from './playback';
import { localRegistry } from './views';
import { MAX_ITEMS, type ItemsObserver, type ItemCommands } from './items';

export function RepeatDemo({
  playback,
  samples,
  onReady,
  renderState,
  commands,
}: {
  readonly playback: Playback;
  readonly samples: readonly string[];
  readonly onReady: () => void;
  readonly renderState: ItemsObserver;
  readonly commands: ItemCommands;
}) {
  const host = useAgent(renderState);
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
    playback.getSnapshot
  );
  useEffect(onReady, [onReady]);
  return (
    <ExampleLayout
      example="render/repeat-loops"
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
        <h1>Repeat Loops</h1>
        <SamplePicker samples={samples} selected={state.selected} onSelect={playback.select} />
      </header>
      <p>
        Add, remove and reorder local items. Each row keeps its identity when
        the list changes. Playback controls keep your edits.
      </p>
      <section aria-label="Item controls" className="controls">
        <div className="buttons">
          <button
            type="button"
            disabled={host.items.length >= MAX_ITEMS}
            onClick={commands.add}
          >
            Add Item
          </button>
          <button
            type="button"
            disabled={host.items.length < 2}
            onClick={commands.reverse}
          >
            Reverse items
          </button>
        </div>
        <p>
          {host.items.length} of {MAX_ITEMS} items. Reloading restores Alpha,
          Beta and Gamma.
        </p>
        <div className="buttons">
          {host.items.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => commands.remove(item.id)}
            >
              Remove {item.label}
            </button>
          ))}
        </div>
      </section>
      <section aria-label="Render output">
        <h2>Render output</h2>
        {state.spec ? (
          <RenderSpec
            spec={state.spec}
            registry={localRegistry}
            state={host}
            loading={state.position < state.total}
          />
        ) : (
          <p className="empty">Play a sample to see its view.</p>
        )}
      </section>
    </ExampleLayout>
  );
}
