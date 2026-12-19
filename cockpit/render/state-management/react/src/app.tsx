// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout, PlaybackControls, SamplePicker } from '../../../../shared/react-example';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAgent } from '@threadplane/react';
import { RenderSpec } from '@threadplane/react/render';
import type { Playback } from './playback';
import { localRegistry } from './views';
import type { DemoObserver, StateEditor } from './state';

export function StateDemo({
  playback,
  renderState,
  onStateEdit,
  samples,
  onReady,
}: {
  readonly playback: Playback;
  readonly renderState: DemoObserver;
  readonly onStateEdit: StateEditor;
  readonly samples: readonly string[];
  readonly onReady: () => void;
}) {
  const host = useAgent(renderState);
  const [ageInput, setAgeInput] = useState(() => ({
    observer: renderState,
    age: host.user.age,
    draft: String(host.user.age),
    error: null as string | null,
  }));
  // React retries this component before committing its children. Keeping this
  // presentation in React state retires accepted spellings on committed changes
  // without mutating refs or the owner during rendering.
  if (
    ageInput.observer !== renderState ||
    (ageInput.error === null && ageInput.age !== host.user.age)
  ) {
    setAgeInput({
      observer: renderState,
      age: host.user.age,
      draft: String(host.user.age),
      error: null,
    });
  }
  const ageDraft = ageInput.draft;
  const ageError = ageInput.error;
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
    playback.getSnapshot
  );
  useEffect(onReady, [onReady]);
  return (
    <ExampleLayout
      example="render/state-management"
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
        <h1>State Management</h1>
        <SamplePicker samples={samples} selected={state.selected} onSelect={playback.select} />
      </header>
      <p>
        Edit the local state and watch its values appear in the view. Playback
        controls keep your edits.
      </p>
      <section aria-label="State controls" className="controls">
        <label>
          Name
          <input
            type="text"
            maxLength={256}
            value={host.user.name}
            onChange={(event) => {
              const value = event.target.value;
              onStateEdit('name', value);
            }}
          />
        </label>
        <label>
          Age
          <input
            type="number"
            min={0}
            max={150}
            step={1}
            value={ageDraft}
            aria-invalid={ageError !== null}
            aria-describedby={ageError ? 'age-error' : undefined}
            onChange={(event) => {
              const draft = event.target.value;
              const error = onStateEdit('age', draft);
              setAgeInput({
                observer: renderState,
                draft,
                error,
                age: error === null ? Number(draft) : host.user.age,
              });
            }}
          />
        </label>
        <label>
          Theme
          <select className="ex-select"
            value={host.settings.theme}
            onChange={(event) => {
              const value = event.target.value;
              onStateEdit('theme', value);
            }}
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        {ageError && (
          <p id="age-error" role="alert">
            {ageError}
          </p>
        )}
        <p>
          Theme changes the displayed value. Reloading restores Alice, age 30,
          and Dark.
        </p>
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
