import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ɵcreateDevelopmentTools } from './development-tools';

interface Report {
  v: number;
  agent: string;
  adapter: string;
  seq: number;
  eventType: string;
  wrote: string[];
  tMs: number;
}
const REPORT_KEYS = [
  'adapter',
  'agent',
  'eventType',
  'seq',
  'tMs',
  'v',
  'wrote',
];

type Global = typeof globalThis & {
  __THREADPLANE_DEVTOOLS_DISABLED__?: unknown;
};
const page = window as unknown as Global;

describe('ɵcreateDevelopmentTools', () => {
  const cleanups: Array<() => void> = [];
  let createTools: typeof ɵcreateDevelopmentTools;

  const listen = <T>(type: string): T[] => {
    const details: T[] = [];
    const listener = (event: Event) =>
      details.push((event as CustomEvent<T>).detail);
    window.addEventListener(type, listener);
    cleanups.push(() => window.removeEventListener(type, listener));
    return details;
  };
  const arm = (armId: string, adapter: string, run: unknown) =>
    window.dispatchEvent(
      new CustomEvent('threadplane:devtools:arm', {
        detail: { v: 1, armId, adapter, runs: [run] },
      })
    );

  beforeEach(async () => {
    // The arm listeners and their store are installed once per page and stay. A
    // fresh module, with the last one's removed, makes each test a new page.
    const add = window.addEventListener.bind(window);
    const spy = vi
      .spyOn(window, 'addEventListener')
      .mockImplementation(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          add(type, listener);
          cleanups.push(() => window.removeEventListener(type, listener));
        }
      );
    cleanups.push(() => spy.mockRestore());
    vi.resetModules();
    ({ ɵcreateDevelopmentTools: createTools } = await import(
      './development-tools'
    ));
  });
  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    Reflect.deleteProperty(
      window,
      Symbol.for('threadplane:devtools:scripted-runs:v1')
    );
    vi.unstubAllEnvs();
    delete page.__THREADPLANE_DEVTOOLS_DISABLED__;
  });

  it('gives every session of one factory one agent id and one seq', () => {
    const reports = listen<Report>('threadplane:devtools');
    const factory = createTools()!;
    const first = factory({ adapter: 'langgraph' })!;
    const second = factory({ adapter: 'langgraph' })!;
    first.report('values', ['values']);
    second.report('values', ['values']);
    expect(reports.map((r) => r.seq)).toEqual([1, 2]);
    expect(reports[1].agent).toBe(reports[0].agent);
  });

  it('gives two factories separate agent ids and counters', () => {
    const reports = listen<Report>('threadplane:devtools');
    createTools()!({ adapter: 'langgraph' })!.report('values', ['values']);
    createTools()!({ adapter: 'langgraph' })!.report('values', ['values']);
    expect(reports.map((r) => r.seq)).toEqual([1, 1]);
    expect(reports[1].agent).not.toBe(reports[0].agent);
  });

  it('sends ag-ui reports as v2 with the ag-ui vocabulary', () => {
    const reports = listen<Report>('threadplane:devtools');
    createTools()!({ adapter: 'ag-ui' })!.report('RUN_STARTED', [
      'interrupts',
      'bogus',
    ]);
    expect(reports).toHaveLength(1);
    expect(Object.keys(reports[0]).sort()).toEqual(REPORT_KEYS);
    expect(reports[0]).toMatchObject({
      v: 2,
      adapter: 'ag-ui',
      eventType: 'RUN_STARTED',
      wrote: ['interrupts'],
    });
  });

  it('sends langgraph reports as v1', () => {
    const reports = listen<Report>('threadplane:devtools');
    createTools()!({ adapter: 'langgraph' })!.report('values', ['values']);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      v: 1,
      adapter: 'langgraph',
      eventType: 'values',
      wrote: ['values'],
    });
  });

  it('dispatches nothing, and uses no seq, when no known name is left', () => {
    const reports = listen<Report>('threadplane:devtools');
    const tools = createTools()!({ adapter: 'ag-ui' })!;
    tools.report('STATE_DELTA', ['bogus']);
    tools.report('STATE_DELTA', []);
    tools.report('STATE_DELTA', ['state']);
    expect(reports.map((r) => [r.seq, r.wrote])).toEqual([[1, ['state']]]);
  });

  it('stops at an opt-out set after creation, for its sessions and for new ones', () => {
    const reports = listen<Report>('threadplane:devtools');
    const factory = createTools()!;
    const tools = factory({ adapter: 'langgraph' })!;
    tools.report('values', ['values']);
    page.__THREADPLANE_DEVTOOLS_DISABLED__ = true;
    tools.report('values', ['values']);
    expect(reports).toHaveLength(1);
    expect(factory({ adapter: 'langgraph' })).toBeUndefined();
  });

  it('keeps a throwing listener away from the caller', () => {
    const uncaught: string[] = [];
    const onError = (event: ErrorEvent) => {
      event.preventDefault();
      uncaught.push(event.message);
    };
    window.addEventListener('error', onError);
    window.addEventListener('threadplane:devtools', () => {
      throw new Error('listener failure');
    });
    const tools = createTools()!({ adapter: 'langgraph' })!;
    expect(() => tools.report('values', ['values'])).not.toThrow();
    expect(uncaught).toEqual([expect.stringContaining('listener failure')]);
  });

  it('reports a cause that is not a string as an empty event type', () => {
    const reports = listen<Report>('threadplane:devtools');
    const tools = createTools()!({ adapter: 'langgraph' })!;
    expect(() =>
      tools.report(undefined as unknown as string, ['values'])
    ).not.toThrow();
    expect(reports).toMatchObject([
      { seq: 1, eventType: '', wrote: ['values'] },
    ]);
  });

  it('takes the armed run for its own adapter only', () => {
    const factory = createTools()!;
    const langgraph = factory({ adapter: 'langgraph' })!;
    const agUi = factory({ adapter: 'ag-ui' })!;
    const run = { events: [{ type: 'RUN_STARTED' }] };
    arm('a1', 'ag-ui', run);
    expect(langgraph.takeScriptedRun()).toBeNull();
    expect(agUi.takeScriptedRun()).toEqual(run);
    expect(agUi.takeScriptedRun()).toBeNull();
  });

  it('holds a run armed before the session first asks for one', () => {
    const acks = listen<{ armId: string; state: string }>(
      'threadplane:devtools:ack'
    );
    const factory = createTools()!;
    arm('early', 'ag-ui', { events: [{ type: 'RUN_STARTED' }] });
    expect(acks).toEqual([]); // nothing listens before a session exists

    const tools = factory({ adapter: 'ag-ui' })!;
    const run = { events: [{ type: 'RUN_ERROR' }] };
    arm('a1', 'ag-ui', run);
    expect(acks.map((a) => [a.armId, a.state])).toEqual([['a1', 'armed']]);
    expect(tools.takeScriptedRun()).toEqual(run);
  });

  it('gives an unknown adapter nothing', () => {
    const factory = createTools()!;
    expect(factory({ adapter: 'other' })).toBeUndefined();
    expect(factory({ adapter: 'toString' })).toBeUndefined();
  });

  it('is undefined in production, outside a browser, and when opted out', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(createTools()).toBeUndefined();
    vi.unstubAllEnvs();
    vi.stubGlobal('window', undefined);
    try {
      expect(createTools()).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
    page.__THREADPLANE_DEVTOOLS_DISABLED__ = true;
    expect(createTools()).toBeUndefined();
    delete page.__THREADPLANE_DEVTOOLS_DISABLED__;
    expect(createTools()).toBeTypeOf('function');
  });
});
