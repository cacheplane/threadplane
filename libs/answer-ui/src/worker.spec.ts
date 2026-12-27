import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { emptyModule } from './empty-module';

const runtime = vi.hoisted(() => ({ created: vi.fn(), run: vi.fn() }));
vi.mock('./runtime', () => ({ createRuntime: runtime.created }));
vi.mock('./guests', () => ({
  createGuests: () => ({ run: runtime.run }),
}));

/** A worker of its own, as a page starts one. */
async function start() {
  vi.resetModules();
  const scope = { postMessage: vi.fn(), onmessage: undefined as unknown };
  vi.stubGlobal('self', scope);
  await import('./worker');
  // It says that it runs before anything is asked of it.
  expect(scope.postMessage.mock.calls).toEqual([['ready']]);
  scope.postMessage.mockClear();
  const send = scope.onmessage as (event: { data: object }) => Promise<void>;
  return { postMessage: scope.postMessage, send: (data: object) => send({ data }) };
}
const said = vi.spyOn(console, 'error');
beforeEach(() => {
  said.mockReset().mockImplementation(() => undefined);
  runtime.created.mockReset().mockResolvedValue({});
  runtime.run.mockReset().mockReturnValue('frame');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a policy that forbids Wasm fails at once and is named once', async () => {
  // Safari compiles a module under such a policy and refuses only to run it.
  // The engine's loader then waits for ever.
  runtime.created.mockReturnValue(new Promise(() => undefined));
  vi.spyOn(WebAssembly, 'instantiate').mockRejectedValue(
    new WebAssembly.CompileError('Refused')
  );
  const { postMessage, send } = await start();
  await send({ type: 'install' });
  await send({ type: 'install' });
  expect(postMessage.mock.calls).toEqual([[null], [null]]);
  expect(runtime.created).not.toHaveBeenCalled();
  expect(said).toHaveBeenCalledOnce();
  expect(said.mock.calls[0][0]).toContain("'wasm-unsafe-eval'");
});

test('a worker that may run Wasm says nothing', async () => {
  const { postMessage, send } = await start();
  await send({ type: 'install' });
  expect(postMessage).toHaveBeenCalledWith('frame');
  expect(said).not.toHaveBeenCalled();
});

test('a worker that sleeps through the end of a WebAssembly call wakes by itself', async () => {
  // As WebKit does: what another thread finished is seen only once something
  // else happens in the worker. Nothing else does, unless it is a timer.
  vi.useFakeTimers();
  const slept: (() => void)[] = [];
  const asleep = () =>
    new Promise<never>((done) => slept.push(() => done({} as never)));
  const { setInterval: every } = globalThis;
  vi.stubGlobal('setInterval', (run: () => void, ms: number) =>
    every(() => {
      run();
      for (const wake of slept.splice(0)) wake();
    }, ms)
  );
  vi.spyOn(WebAssembly, 'instantiate').mockImplementation(asleep);
  runtime.created.mockImplementation(asleep);
  const { postMessage, send } = await start();
  void send({ type: 'install' });
  await vi.advanceTimersByTimeAsync(200);
  expect(postMessage).toHaveBeenCalledExactlyOnceWith('frame');
  // An open worker does not keep waking.
  expect(vi.getTimerCount()).toBe(0);
});

test('a worker that could not start does not keep waking', async () => {
  vi.useFakeTimers();
  runtime.created.mockRejectedValue(Error('No memory'));
  const { postMessage, send } = await start();
  await send({ type: 'install' });
  expect(postMessage).toHaveBeenCalledExactlyOnceWith(null);
  expect(vi.getTimerCount()).toBe(0);
});

test('an engine sent as bytes is compiled in the worker', async () => {
  const { send } = await start();
  const module = await WebAssembly.compile(emptyModule);
  await send({ type: 'install', wasm: emptyModule, compact: true });
  expect(runtime.created).toHaveBeenLastCalledWith(
    expect.any(WebAssembly.Module),
    true
  );
  const other = await start();
  await other.send({ type: 'install', wasm: module });
  expect(runtime.created).toHaveBeenLastCalledWith(module, undefined);
});

test('a shared worker knows how long the page waits for each reply', async () => {
  const { postMessage, send } = await start();
  const request = { type: 'input' };
  await send({ type: 'pool', id: 1, seq: 2, wait: 1500, request });
  expect(runtime.run).toHaveBeenCalledWith(1, request, true, 1500);
  expect(postMessage).toHaveBeenCalledWith({ id: 1, seq: 2, reply: 'frame' });
});
