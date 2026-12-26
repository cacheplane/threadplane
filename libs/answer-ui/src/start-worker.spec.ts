import { expect, test, vi } from 'vitest';
import { workerStarter } from './start-worker';
import { Unavailable } from './unavailable';

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(readonly way = 0) {}
  say(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
  fail(message = '') {
    this.onerror?.({ message } as ErrorEvent);
  }
}
/** Ways that make workers, and the workers in the order they were made. */
function setup(count = 2) {
  const made: FakeWorker[] = [];
  const ways = Array.from({ length: count }, (_, way) =>
    vi.fn((): Worker | Promise<Worker> => {
      const worker = new FakeWorker(way);
      made.push(worker);
      return worker as unknown as Worker;
    })
  );
  const report = vi.fn();
  const start = () => {
    const port = spawn();
    port.onmessage = vi.fn();
    port.onerror = vi.fn();
    return port;
  };
  const spawn = workerStarter(ways, report);
  return { made, ways, report, start };
}
const settled = () => new Promise((done) => setTimeout(done));

test('a worker gets what was sent before it ran, in order, and its first message is not a reply', async () => {
  const { made, start } = setup();
  const port = start();
  port.postMessage('one');
  port.postMessage('two');
  await settled();
  expect(made[0].postMessage).not.toHaveBeenCalled();
  made[0].say('ready');
  expect(made[0].postMessage.mock.calls).toEqual([['one'], ['two']]);
  expect(port.onmessage).not.toHaveBeenCalled();
  port.postMessage('three');
  expect(made[0].postMessage).toHaveBeenLastCalledWith('three');
  made[0].say('frame');
  expect(port.onmessage).toHaveBeenCalledExactlyOnceWith({ data: 'frame' });
});

test('a way that fails gives way to the next, which every later worker takes at once', async () => {
  const { made, ways, report, start } = setup();
  const port = start();
  port.postMessage('one');
  await settled();
  made[0].fail();
  await settled();
  expect(made[0].terminate).toHaveBeenCalledOnce();
  made[1].say('ready');
  expect(made[1].postMessage).toHaveBeenCalledExactlyOnceWith('one');
  start();
  await settled();
  expect(made.map(({ way }) => way)).toEqual([0, 1, 1]);
  expect(ways[0]).toHaveBeenCalledOnce();
  expect(port.onerror).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});

test('a worker that ran and failed is lost, and what it ran is not run again', async () => {
  const { made, start } = setup();
  const port = start();
  await settled();
  made[0].say('ready');
  made[0].fail('crashed');
  await settled();
  expect(made).toHaveLength(1);
  expect(port.onerror).toHaveBeenCalledExactlyOnceWith({ message: 'crashed' });
});

test('when no way is left the page hears it once, with every reason and the file that did not arrive', async () => {
  const { made, ways, report, start } = setup(3);
  const missing = new Unavailable('A file did not load');
  const refused = Error('Refused');
  ways[0].mockRejectedValueOnce(missing);
  ways[1].mockImplementationOnce(() => {
    throw refused;
  });
  const port = start();
  await settled();
  expect(port.onerror).not.toHaveBeenCalled();
  made[0].fail();
  expect(port.onerror).toHaveBeenCalledExactlyOnceWith({ error: missing });
  expect(report).toHaveBeenCalledExactlyOnceWith([
    missing,
    refused,
    'A worker did not start',
  ]);
  // The first way may work the next time.
  start();
  await settled();
  expect(made.at(-1)?.way).toBe(0);
});

test('a browser that makes no worker at all is told after the caller listens', async () => {
  const { ways, start } = setup(1);
  ways[0].mockImplementation(() => {
    throw ReferenceError('Worker is not defined');
  });
  const port = start();
  expect(port.onerror).not.toHaveBeenCalled();
  await settled();
  expect(port.onerror).toHaveBeenCalledExactlyOnceWith({ error: undefined });
});

test('a port that is closed starts no worker, and ends one that arrives late', async () => {
  const { made, ways, start } = setup();
  start().terminate();
  await settled();
  expect(ways[0]).not.toHaveBeenCalled();
  let arrive: (worker: Worker) => void = () => undefined;
  ways[0].mockReturnValueOnce(new Promise((done) => (arrive = done)));
  const port = start();
  port.postMessage('one');
  await settled();
  port.terminate();
  const late = new FakeWorker();
  arrive(late as unknown as Worker);
  await settled();
  expect(late.terminate).toHaveBeenCalledOnce();
  expect(late.postMessage).not.toHaveBeenCalled();
  expect(made).toHaveLength(0);
  expect(ways[1]).not.toHaveBeenCalled();
});
