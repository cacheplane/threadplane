import { it, expect, vi } from 'vitest';
import { basicCatalogId } from '@threadplane/a2ui';
import {
  createA2uiSurfaces,
  createA2uiMessageReader,
  replayA2uiSurface,
} from './index.js';
const surfaceId = 'trip';
const root = {
  id: 'root',
  component: 'TextField',
  label: 'Name',
  value: { '@path': '/name' },
};
const create = {
  version: '1.0',
  createSurface: {
    catalogId: basicCatalogId,
    surfaceId,
    components: [root],
    dataModel: { name: 'Ada' },
  },
};
const remove = { version: '1.0', deleteSurface: { surfaceId } };
it('publishes owned snapshots, including edits made through a live node', () => {
  const store = createA2uiSurfaces();
  const notify = vi.fn();
  const release = store.subscribe(notify);
  const input = structuredClone(create);
  store.apply(input);
  input.createSurface.dataModel.name = 'other';
  const first = store.getSnapshot();
  expect(first.surfaces[0]).toMatchObject({
    catalogId: basicCatalogId,
    dataModel: { name: 'Ada' },
  });
  expect(Object.isFrozen(first.surfaces[0].components[0].value)).toBe(true);
  expect(store.setValue(surfaceId, '/name', 'Ada')).toBe(false);
  expect(store.getSnapshot()).toBe(first);
  store.runtime.surface(surfaceId)?.root?.edit('Grace');
  expect(store.getSnapshot().surfaces[0].dataModel.name).toBe('Grace');
  expect(first.surfaces[0].dataModel.name).toBe('Ada');
  expect(notify).toHaveBeenCalledTimes(2);
  release();
  store.runtime.apply(remove);
  expect(store.getSnapshot().surfaces).toEqual([]);
  expect(store.setValue(surfaceId, '/name', 'Ada')).toBe(false);
  expect(notify).toHaveBeenCalledTimes(2);
  store.dispose();
  expect(() => store.apply(create)).toThrow();
});
it('publishes only live roots and replaces descriptors by ID', () => {
  const store = createA2uiSurfaces();
  store.apply({
    version: '1.0',
    createSurface: { catalogId: basicCatalogId, surfaceId },
  });
  expect(store.getSnapshot().surfaces).toHaveLength(0);
  for (const label of ['First', 'Second'])
    store.apply({
      version: '1.0',
      updateComponents: { surfaceId, components: [{ ...root, label }] },
    });
  const surface = store.getSnapshot().surfaces[0];
  expect(surface.components).toEqual([{ ...root, label: 'Second' }]);
  const replay = replayA2uiSurface(surface);
  expect(replay.surface(surfaceId)?.root?.editable).toBe(false);
  replay.dispose();
  store.dispose();
});
it('rejects model sharing without permission and publishes metadata separately', () => {
  const shared = {
    ...create,
    createSurface: { ...create.createSurface, sendDataModel: true },
  };
  expect(() => createA2uiSurfaces().apply(shared)).toThrow();
  const store = createA2uiSurfaces({ allowDataModel: true });
  store.apply(shared);
  expect(store.runtime.metadata().a2uiRendererDataModel?.surfaces.trip).toEqual(
    { name: 'Ada' }
  );
  store.dispose();
});
it('validates RPC in message text without invoking a transport, while live sessions respond once', async () => {
  const run = vi.fn(() => 6);
  const send = vi.fn();
  const runtime = {
    send,
    rendererFunctions: [
      {
        catalogId: 'example.tools',
        name: 'double',
        allowedCallers: 'agentOnly' as const,
        acceptArgs: () => true,
        acceptResult: () => true,
        run,
      },
    ],
  };
  const request = {
    version: '1.0',
    callRendererFunction: {
      functionCallId: 'once',
      callFunction: {
        catalogId: 'example.tools',
        '@call': 'double',
        args: { n: 3 },
      },
    },
  };
  const line = JSON.stringify(request) + '\n';
  for (const options of [runtime, { ...runtime, send: undefined }]) {
    const reader = createA2uiMessageReader(options);
    expect(reader.read(line, true).rejected).toBe(false);
    const response = {
      version: '1.0',
      agentFunctionResponse: { functionCallId: 'old', value: 6 },
    };
    const result = reader.read(
      line + JSON.stringify(response) + '\n' + JSON.stringify(create),
      false
    );
    expect(result.rejected).toBe(false);
    expect(result.store.getSnapshot().surfaces).toHaveLength(1);
    expect(
      reader.read(
        JSON.stringify({ version: '1.0', callRendererFunction: {} }),
        false
      ).rejected
    ).toBe(true);
    reader.dispose();
  }
  expect(run).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  const disconnected = createA2uiSurfaces({ ...runtime, send: undefined });
  expect(() => disconnected.apply(request)).toThrow('No A2UI return channel');
  expect(run).not.toHaveBeenCalled();
  disconnected.dispose();
  const live = createA2uiSurfaces(runtime);
  live.apply(request);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(() => live.apply(request)).toThrow();
  expect(run).toHaveBeenCalledTimes(1);
  live.dispose();
});

it('retains edits on callback changes and releases the store when edit permissions change', () => {
  const reader = createA2uiMessageReader();
  const source = JSON.stringify(create);
  const { store } = reader.read(source, false);
  store.setValue(surfaceId, '/name', 'Grace');
  expect(reader.read(source, false, { send: vi.fn() }).store).toBe(store);
  const history = reader.read(source, false, { readOnly: true }).store;
  expect(history.runtime.surface(surfaceId)?.root?.editable).toBe(false);
  expect(() => store.apply(create)).toThrow();
  reader.dispose();
});

it('consumes complete lines exactly once and replaces sessions on rewrite', () => {
  const reader = createA2uiMessageReader();
  const line = JSON.stringify(create);
  expect(reader.read(line, true).store.getSnapshot().surfaces).toHaveLength(0);
  const { store } = reader.read(line + '\n', true);
  store.setValue(surfaceId, '/name', 'Grace');
  expect(
    reader.read(line + '\n', false).store.runtime.model(surfaceId)
  ).toEqual({ name: 'Grace' });
  expect(
    reader.read(line + '\n' + JSON.stringify(remove), false).store.getSnapshot()
      .surfaces
  ).toEqual([]);
  expect(reader.read(line, false).store.runtime.model(surfaceId)).toEqual({
    name: 'Ada',
  });
  expect(() => store.apply(create)).toThrow();
  reader.dispose();
});
it('waits for all action recipients without blocking edits or retaining disposed listeners', async () => {
  let finish!: () => void;
  const send = vi.fn(async () => undefined);
  const store = createA2uiSurfaces({ send });
  const listener = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  store.listen(listener);
  store.apply({
    ...create,
    createSurface: {
      ...create.createSurface,
      components: [
        {
          id: 'root',
          component: 'Button',
          child: 'text',
          action: { event: { name: 'book' } },
        },
        { id: 'text', component: 'Text', text: 'Book' },
      ],
    },
  });
  const press = () => store.runtime.surface(surfaceId)?.root?.press();
  await press();
  await press();
  expect(store.getSnapshot().actionPending).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(store.setValue(surfaceId, '/name', 'Lin')).toBe(true);
  finish();
  await vi.waitFor(() => expect(store.getSnapshot().actionPending).toBeFalsy());
  await press();
  expect(listener).toHaveBeenCalledTimes(2);
  const notify = vi.fn();
  store.subscribe(notify);
  store.dispose();
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(notify).not.toHaveBeenCalled();
});

it('rejects oversized lines before and after the final newline', () => {
  const reader = createA2uiMessageReader();
  const oversized = ' '.repeat(1048576) + JSON.stringify(create);
  expect(reader.read(oversized, true).rejected).toBe(true);
  expect(reader.read(oversized + '\n', false).rejected).toBe(true);
  expect(reader.read(JSON.stringify(create), false).rejected).toBe(false);
  reader.dispose();
});
it('preserves edits while an unfinished line changes', () => {
  const reader = createA2uiMessageReader();
  const line = JSON.stringify(create) + '\n';
  const { store } = reader.read(line + '{"ve', true);
  store.setValue(surfaceId, '/name', 'Grace');
  expect(
    reader.read(line + '{"del', true).store.runtime.model(surfaceId)
  ).toEqual({ name: 'Grace' });
  expect(reader.read(line + 'bad\n', true).rejected).toBe(true);
  reader.dispose();
});
it('keeps one session and reports once while a rejected message streams on', () => {
  const send = vi.fn();
  const reader = createA2uiMessageReader({ send });
  const unknown = {
    version: '1.0',
    updateComponents: { surfaceId, components: [{ ...root, unknown: 1 }] },
  };
  let source = JSON.stringify(create) + '\n' + JSON.stringify(unknown) + '\n';
  const { store, rejected } = reader.read(source, true);
  expect(rejected).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  for (const chunk of ['{"ver', 'sion"', ':"1.0"}\n', '{', '}\n{']) {
    const next = reader.read((source += chunk), true);
    expect(next.rejected).toBe(true);
    expect(next.store).toBe(store);
  }
  expect(reader.read(source + '}', false).store).toBe(store);
  expect(send).toHaveBeenCalledTimes(1);
  // A rewrite or a policy change still starts over.
  expect(reader.read(JSON.stringify(create), false).rejected).toBe(false);
  reader.dispose();
});
it('replays a rejected message once without the edits that made it fail', () => {
  const reader = createA2uiMessageReader();
  const line =
    JSON.stringify({
      ...create,
      createSurface: { ...create.createSurface, dataModel: {} },
    }) + '\n';
  reader.read(line, true).store.setValue(surfaceId, '/name', 'Grace');
  // The path is free in the message itself, but the edit put a string there.
  const update = {
    version: '1.0',
    updateDataModel: { surfaceId, path: '/name/first', value: 'Ada' },
  };
  const source = line + JSON.stringify(update) + '\n{';
  expect(reader.read(source, true).rejected).toBe(true);
  const next = reader.read(source + '"', true);
  expect(next.rejected).toBe(false);
  expect(next.store.runtime.model(surfaceId)).toEqual({
    name: { first: 'Ada' },
  });
  reader.dispose();
});
it('reads a last line again when a rejected message resumes', () => {
  const reader = createA2uiMessageReader();
  const source = JSON.stringify(create);
  expect(reader.read(source.slice(0, -1), false).rejected).toBe(true);
  expect(reader.read(source + '\n', true).rejected).toBe(false);
  reader.dispose();
});
it.each([undefined, 'v0.9', 'v0.9.1', '2.0'])(
  'makes unsupported history inert (%s)',
  (version) => {
    const reader = createA2uiMessageReader();
    const result = reader.read(
      JSON.stringify({ ...create, version }) + '\n' + JSON.stringify(create),
      false
    );
    expect(result.rejected).toBe(true);
    expect(result.store.getSnapshot().surfaces).toHaveLength(0);
    reader.dispose();
  }
);
