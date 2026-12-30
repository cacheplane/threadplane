'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createA2uiRuntime, type A2uiRuntime } from '@threadplane/a2ui';
import { createRenderState } from '@threadplane/content/render-state';
import { A2uiSurface } from '@threadplane/react/a2ui';
import { RenderSpec, type RenderViewProps } from '@threadplane/react/render';
import { quieter, spec, surface } from './volume';

function Volume({ props, bindings, set }: RenderViewProps) {
  const path = bindings?.['value'];
  return (
    <label>
      Volume
      <input
        type="range"
        min="0"
        max="100"
        value={Number(props['value'])}
        onChange={(event) => {
          if (path) set?.(path, event.currentTarget.valueAsNumber);
        }}
      />
    </label>
  );
}

const registry = { Volume };

export function VolumeSpec() {
  const [store] = useState(() => createRenderState({ volume: 60 }));
  const read = () => Number(store.get('/volume'));
  const volume = useSyncExternalStore(store.subscribe, read, read);
  return (
    <>
      <RenderSpec spec={spec} registry={registry} store={store} />
      <output>/volume = {volume}</output>
      <button type="button" onClick={() => store.set('/volume', 25)}>
        Set to 25
      </button>
    </>
  );
}

export function VolumeSurface() {
  const [runtime, setRuntime] = useState<A2uiRuntime>();
  useEffect(() => {
    const player = createA2uiRuntime();
    player.apply(surface);
    setRuntime(player);
    return () => player.dispose();
  }, []);
  return runtime ? <Player runtime={runtime} /> : null;
}

function Player({ runtime }: { runtime: A2uiRuntime }) {
  const volume = useSyncExternalStore(runtime.subscribe, () =>
    Number(runtime.model('player')?.['volume'])
  );
  return (
    <>
      <A2uiSurface runtime={runtime} surfaceId="player" />
      <output>/volume = {volume}</output>
      <button type="button" onClick={() => runtime.apply(quieter)}>
        Set to 25
      </button>
    </>
  );
}
