import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Frame } from './api';
import { createWorkflow, lightweight } from './effects';
import { effectInterpreter } from './effect';
import { roomService, roomWorkflow } from '../demo/room-service';
import { validateFrame } from './protocol';

function frame(rooms = 3): Frame {
  return {
    revision: 3,
    nodes: [
      {
        type: 'resource',
        name: 'availability',
        args: [rooms, 4],
        debounceMs: 10,
        refreshMs: 1000,
      },
      { type: 'command', name: 'hold', resource: 'availability' },
      { type: 'timer', command: 'hold' },
    ],
  };
}
test('validates names, bounded arguments and timing', () => {
  for (const patch of [
    { name: 'https://invalid' },
    { args: [null] },
    { args: Array(9).fill(1) },
    { refreshMs: 10 },
    { debounceMs: -1 },
  ]) {
    expect(() =>
      validateFrame({ revision: 1, nodes: [{ ...frame().nodes[0], ...patch }] })
    ).toThrow();
  }
});
afterEach(() => {
  vi.useRealTimers();
});
describe.each([
  ['native', lightweight],
  ['effect', effectInterpreter],
] as const)('%s workflows', (_, interpreter) => {
  test('fans out once, retries only failed dependencies and invalidates descendants', async () => {
    vi.useFakeTimers();
    const resource = (name: string, args: number[], dependsOn?: string[]) => ({
      type: 'resource' as const,
      name,
      args,
      dependsOn,
      debounceMs: 0,
      refreshMs: 10000,
    });
    const frame = (n: number): Frame => ({
      revision: 5,
      nodes: [
        resource('total', [], ['cost', 'tax']),
        resource('cost', [n], ['trip']),
        resource('tax', [], ['trip']),
        resource('trip', []),
        { type: 'command', name: 'buy', resource: 'total' },
      ],
    });
    const trip = vi.fn(async () => 7);
    const cost = vi.fn(async (args: readonly number[]) => args[0]);
    const tax = vi.fn(async () => 2).mockRejectedValueOnce(Error('offline'));
    const total = vi.fn(
      async (
        _args: readonly number[],
        _signal: AbortSignal,
        inputs: ReadonlyMap<string, unknown>
      ) => Number(inputs.get('cost')) + Number(inputs.get('tax'))
    );
    const run = vi.fn(async (n: number) => n);
    const flow = createWorkflow({
      resource: 'total',
      command: 'buy',
      allowedInputs: ['cost', 'tax'],
      load: total,
      dependencies: {
        trip: { load: trip, allowedInputs: ['cost'] },
        cost: { load: cost, allowedInputs: ['trip'] },
        tax: { load: tax, allowedInputs: ['trip'] },
      },
      canRun: (n) => n <= 5,
      run,
      onChange: vi.fn(),
      interpreter,
    });
    const cycle = frame(1);
    cycle.nodes[3] = resource('trip', [], ['cost']);
    flow.update(cycle, 'active');
    expect(flow.getSnapshot().status).toBe('failed');
    const unapproved = frame(1);
    unapproved.nodes[2] = resource('tax', [], ['cost']);
    flow.update(unapproved, 'active');
    expect(trip).not.toHaveBeenCalled();
    flow.update(frame(3), 'active');
    await vi.advanceTimersByTimeAsync(1);
    expect(flow.getSnapshot()).toMatchObject({
      failedResource: 'tax',
      canExecute: false,
    });
    expect(total).not.toHaveBeenCalled();
    flow.refresh();
    await vi.advanceTimersByTimeAsync(1);
    expect(flow.getSnapshot()).toMatchObject({ value: 5, canExecute: true });
    expect(cost).toHaveBeenCalledOnce();
    expect(tax).toHaveBeenCalledTimes(2);
    flow.update(frame(5), 'active');
    expect(await flow.execute()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(flow.getSnapshot()).toMatchObject({ value: 7, canExecute: false });
    expect(trip).toHaveBeenCalledOnce();
    expect(cost).toHaveBeenCalledTimes(2);
    expect(tax).toHaveBeenCalledTimes(2);
    expect(run).not.toHaveBeenCalled();
    flow.dispose();
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  test('finishes a pending hold offscreen and reveals a late timer without reissuing it', async () => {
    vi.useFakeTimers();
    const service = roomService(5, 3000);
    const flow = roomWorkflow(interpreter, vi.fn(), service);
    const partial = frame();
    partial.nodes.pop();
    flow.update(partial, 'active');
    await vi.advanceTimersByTimeAsync(20);
    const held = flow.execute();
    flow.update(partial, 'suspending');
    await vi.advanceTimersByTimeAsync(1100);
    expect(await held).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    flow.update(partial, 'active');
    await vi.advanceTimersByTimeAsync(20);
    expect(flow.getSnapshot().secondsLeft).toBeUndefined();
    flow.update(frame(), 'active');
    expect(flow.getSnapshot()).toMatchObject({
      secondsLeft: 2,
      canExecute: false,
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(flow.getSnapshot()).toMatchObject({
      command: 'idle',
      canExecute: true,
    });
    expect(service.counts().holds).toBe(1);
    flow.dispose();
  });
  test('coalesces edits, deduplicates frames, suspends polling and expires from a receipt after resume', async () => {
    vi.useFakeTimers();
    const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    const service = roomService(5, 2200);
    const flow = roomWorkflow(interpreter, vi.fn(), service);
    flow.update(frame(4), 'active');
    await advance(5);
    flow.update(frame(), 'active');
    await advance(20);
    expect(flow.getSnapshot().canExecute).toBe(true);
    flow.update(frame(), 'active');
    await advance(1010);
    expect(service.counts()).toEqual({ checks: 2, holds: 0 });
    const result = flow.execute();
    expect(await flow.execute()).toBe(false);
    flow.update(frame(2), 'active');
    await advance(20);
    expect(await result).toBe(true);
    expect(flow.getSnapshot()).toMatchObject({
      value: { rooms: 2 },
      receipt: { quote: { rooms: 3 } },
      secondsLeft: 3,
      canExecute: false,
    });
    await advance(250);
    expect(flow.getSnapshot().secondsLeft).toBe(2);
    flow.update(frame(2), 'suspended');
    await advance(3000);
    expect(service.counts()).toEqual({ checks: 3, holds: 1 });
    expect(await flow.execute()).toBe(false);
    flow.update(frame(2), 'active');
    await advance(20);
    expect(flow.getSnapshot()).toMatchObject({
      command: 'idle',
      canExecute: true,
      secondsLeft: undefined,
    });
    expect(service.counts()).toEqual({ checks: 4, holds: 1 });
    flow.dispose();
    await advance(2000);
    expect(service.counts().checks).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
  });
  test('accepts only bound declarations, discards late reads and never issues a command from a frame', async () => {
    const load = vi.fn(
      (args: readonly number[], signal: AbortSignal) =>
        new Promise<number>((resolve) => {
          requests.push({ resolve, signal, value: args[0] });
        })
    );
    const requests: {
      resolve: (v: number) => void;
      signal: AbortSignal;
      value: number;
    }[] = [];
    const run = vi.fn(async () => {
      throw Error('offline');
    });
    const flow = createWorkflow({
      resource: 'availability',
      command: 'hold',
      load,
      run,
      interpreter,
      onChange: vi.fn(),
    });
    try {
      const invalid = frame();
      invalid.nodes.push(invalid.nodes[0]);
      flow.update(invalid, 'active');
      expect(load).not.toHaveBeenCalled();
      flow.update(frame(), 'active');
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      const partial = frame(2);
      flow.update({ ...partial, nodes: partial.nodes.slice(0, 1) }, 'active');
      await vi.waitFor(() => expect(requests).toHaveLength(2));
      expect(requests[0].signal.aborted).toBe(true);
      requests[1].resolve(2);
      await vi.waitFor(() => expect(flow.getSnapshot().value).toBe(2));
      expect(await flow.execute()).toBe(false);
      requests[0].resolve(3);
      flow.update(partial, 'active');
      expect(run).not.toHaveBeenCalled();
      expect(await flow.execute()).toBe(false);
      expect(flow.getSnapshot()).toMatchObject({ value: 2, command: 'failed' });
      flow.update(partial, 'active');
      expect(run).toHaveBeenCalledOnce();
    } finally {
      flow.dispose();
    }
  });
  test('bounds stalled I/O, supports manual retry and aborts pending writes on teardown', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const stall = (s: AbortSignal) => {
      signal = s;
      return new Promise<number>(() => undefined);
    };
    const load = vi.fn((_: readonly number[], s: AbortSignal) => stall(s));
    const onChange = vi.fn();
    const flow = createWorkflow({
      resource: 'availability',
      command: 'hold',
      load,
      run: (_, s) => stall(s),
      onChange,
      interpreter,
      timeoutMs: 50,
    });
    flow.update(frame(), 'active');
    await vi.advanceTimersByTimeAsync(80);
    expect(signal?.aborted).toBe(true);
    expect(flow.getSnapshot().status).toBe('failed');
    load.mockResolvedValueOnce(3);
    flow.refresh();
    await vi.advanceTimersByTimeAsync(5);
    const result = flow.execute();
    await vi.advanceTimersByTimeAsync(5);
    expect(signal?.aborted).toBe(false);
    flow.dispose();
    onChange.mockClear();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toBe(false);
    expect(signal?.aborted).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
