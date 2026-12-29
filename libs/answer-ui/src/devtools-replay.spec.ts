import { afterEach, expect, test, vi } from 'vitest';
import { readCollection } from '../demo/inspection';
import { replay } from '../demo/replay';
import { createAnswerUi } from './index';
import type { AnswerUiHandleOptions, Frame } from './api';

vi.mock('./index', () => ({ createAnswerUi: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const block = '```answer-ui-v1\nfunction Answer() { return <text>Hi</text> }\n```';
const slider = (value: number): Frame => ({
  revision: 1, nodes: [{ type: 'slider', label: 'Amount', value, min: 1, max: 10 }],
});

function start(text = block) {
  vi.stubGlobal('window', globalThis);
  function worker(options: AnswerUiHandleOptions) {
    let deliver = () => { /* set below */ };
    const final = new Promise<void>(resolve => { deliver = resolve; });
    return {
      ...options, deliver, install: vi.fn(), input: vi.fn(), dispose: vi.fn(), whenFrame: vi.fn(() => final),
    };
  }
  const workers: ReturnType<typeof worker>[] = [];
  vi.mocked(createAnswerUi).mockImplementation(options => {
    const handle = worker(options);
    workers.push(handle);
    return handle;
  });
  const ui = {
    event: vi.fn(), progress: vi.fn(), show: vi.fn(), snapshot: vi.fn(), fail: vi.fn(), finish: vi.fn(),
  };
  const [reply] = readCollection([{
    id: 'area', turns: ['Question'], replies: [{ question: 'Question', text }],
  }])[0].replies;
  const player = replay(reply, 'area.1', ui);
  player.play();
  return { player, ui, workers };
}

test('late first block preserves block indices and delays evidence until all final frames arrive', async () => {
  const { player, ui, workers } = start(block + '\n\n' + block);
  expect(ui.fail).not.toHaveBeenCalled();
  const [first, second] = workers;
  second.onFrame(slider(2));
  second.deliver();
  await Promise.resolve();
  const [preview] = ui.show.mock.calls[0];
  expect(preview.map((frame: Frame) => frame.nodes.length)[1]).toBe(1);
  expect(0 in preview).toBe(false);
  player.input(1, 0, 3);
  expect(second.input).toHaveBeenCalledWith(0, 3);
  expect(first.input).not.toHaveBeenCalled();
  expect(ui.snapshot).not.toHaveBeenCalled();
  first.onFrame(slider(4));
  first.deliver();
  await vi.waitFor(() => expect(ui.snapshot).toHaveBeenCalledTimes(1));
  expect(ui.snapshot).toHaveBeenCalledWith({ message: 'area.1', controls: ['number'], changed: false });
  for (const worker of workers) expect(worker.whenFrame).toHaveBeenCalledWith(1);
  player.dispose();
  for (const worker of workers) expect(worker.dispose).toHaveBeenCalledOnce();
});

test('restorations, no-ops and streaming revisions do not turn into edits', async () => {
  const { player, ui, workers: [worker] } = start();
  worker.onFrame(slider(3));
  worker.deliver();
  await vi.waitFor(() => expect(ui.snapshot).toHaveBeenCalledOnce());
  const restored = { code: 'constraint' as const, index: 0, revision: 1 };
  player.input(0, 0, 4);
  worker.onFrame(slider(3));
  await Promise.resolve();
  player.input(0, 0, 6);
  worker.onFrame(slider(5));
  worker.onInputRejected?.(restored);
  await Promise.resolve();
  player.input(0, 0, 9);
  worker.onFrame({ ...slider(8), revision: 2 });
  await Promise.resolve();
  expect(ui.snapshot.mock.calls.every(([s]) => s.changed === false)).toBe(true);
  player.input(0, 0, 6);
  worker.onFrame({ ...slider(6), revision: 2 });
  await Promise.resolve();
  expect(ui.snapshot).toHaveBeenLastCalledWith({ message: 'area.1', controls: ['number'], changed: true });
  player.dispose();
});

test('disposal and worker failure cannot leak a provisional snapshot to another turn', async () => {
  for (const failed of [true, false]) {
    const { player, ui, workers: [worker] } = start();
    worker.onFrame(slider(4));
    if (failed) worker.onError({ code: 'guest-failed', revision: 1 });
    else player.dispose();
    worker.deliver();
    await Promise.resolve();
    await Promise.resolve();
    expect(ui.snapshot).not.toHaveBeenCalled();
    expect(ui.fail).toHaveBeenCalledTimes(failed ? 1 : 0);
    expect(worker.dispose).toHaveBeenCalledOnce();
  }
});
