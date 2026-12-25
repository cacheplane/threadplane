import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Component, Injector, runInInjectionContext, signal, type InputSignal, type Signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ChatGenerativeUiComponent } from '../../primitives/chat-generative-ui/chat-generative-ui.component';
import type { AgentClientTools } from '@threadplane/core';
import { z } from 'zod/v4';
import { ChatComponent } from './chat.component';
import { mockAgent, type MockAgent } from '../../testing/mock-agent';
import { tools, action, view, ask } from '../../client-tools/tools';
import { makeGuard, makeGuardStore } from '../../../testing/client-tool-guard';
import type { ToolCall } from '../../agent';
import { setSignalInput } from '../../../testing/set-signal-input';

class FakeAskComponent {}
class FakeViewComponent {
  declare city: InputSignal<string>;
}

/** The calls each hand-built capability's agent lists in `pendingClientTools`. */
const pendingByCapability = new WeakMap<AgentClientTools, Signal<readonly ToolCall[]>>();

function makeFakeCapability() {
  const pending = signal<readonly ToolCall[]>([]);
  const resolve = vi.fn<AgentClientTools['resolve']>();
  const setCatalog = vi.fn<AgentClientTools['setCatalog']>();
  const capability: AgentClientTools = { setCatalog, resolve };
  pendingByCapability.set(capability, pending);
  return { pending, resolve, setCatalog, capability };
}

/**
 * A mockAgent with a hand-built clientTools capability in place of the fake
 * session's, and that capability's pending list as `pendingClientTools`.
 */
function agentWithClientTools(cap: AgentClientTools): MockAgent {
  return {
    ...mockAgent({ messages: [] }),
    clientTools: cap,
    pendingClientTools: pendingByCapability.get(cap) ?? signal<readonly ToolCall[]>([]),
  } as MockAgent;
}

function makeScriptedClientToolAgent() {
  const pending = signal<readonly ToolCall[]>([]);
  const resolve = vi.fn<AgentClientTools['resolve']>((id) => {
    pending.update((calls) => calls.filter((call) => call.id !== id));
  });
  const setCatalog = vi.fn<AgentClientTools['setCatalog']>();
  const capability: AgentClientTools = { setCatalog, resolve };
  pendingByCapability.set(capability, pending);
  return {
    agent: agentWithClientTools(capability),
    emitPending(call: ToolCall): void {
      pending.set([call]);
    },
    resolve,
    setCatalog,
  };
}

const clientToolRegistry = tools({
  get_weather: action(
    'Get the weather',
    z.object({ city: z.string() }),
    async (a) => ({ temp: 70, city: a.city }),
  ),
  weather_card: view(
    'Show weather details',
    z.object({ city: z.string() }),
    FakeViewComponent,
  ),
  confirm: ask(
    'Confirm an action',
    z.object({}),
    FakeAskComponent,
  ),
});

/**
 * The executor races each handler against its abort signal, so a settlement is
 * several ticks deep — keep this comfortably above the longest chain.
 */
async function drainMicrotasks(rounds = 12): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

describe('ChatComponent — client-tools wiring', () => {
  let injector: Injector;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    injector = TestBed.inject(Injector);
  });

  it('connects the coordinator and ships the catalog once the agent is set', async () => {
    const cap = makeFakeCapability();
    runInInjectionContext(injector, () => {
      const c = new ChatComponent();
      setSignalInput(c.clientTools, clientToolRegistry);
      setSignalInput(c.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    // connect() is deferred to a microtask (it installs effects, which can't run
    // inside the readiness effect's reactive context).
    await drainMicrotasks();

    expect(cap.setCatalog).toHaveBeenCalledOnce();
    const names = cap.setCatalog.mock.calls[0][0].map((s) => s.name);
    expect(names).toContain('get_weather');
    expect(names).toContain('weather_card');
    expect(names).toContain('confirm');
  });

  it('excludes client view/ask tool names from the default tool-call cards', () => {
    runInInjectionContext(injector, () => {
      const c = new ChatComponent();
      setSignalInput(c.clientTools, clientToolRegistry);
      setSignalInput(c.agent, agentWithClientTools(makeFakeCapability().capability));
      // ask-kind tool is a view component → excluded; function tools are not.
      expect(c.viewToolNames()).toContain('weather_card');
      expect(c.viewToolNames()).toContain('confirm');
      expect(c.excludedToolNames()).toContain('weather_card');
      expect(c.excludedToolNames()).toContain('confirm');
      expect(c.viewToolNames()).not.toContain('get_weather');
    });
  });

  it('moves the executor and catalog to a replacement agent with the same registry', async () => {
    const first = makeScriptedClientToolAgent();
    const second = makeScriptedClientToolAgent();
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', first.agent);
    fixture.componentRef.setInput('clientTools', clientToolRegistry);
    fixture.detectChanges();
    await drainMicrotasks();
    const viewCall: ToolCall = { id: 'same', name: 'weather_card', args: { city: 'SF' }, status: 'pending' };
    first.emitPending(viewCall);
    fixture.detectChanges();
    expect(first.resolve).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('agent', second.agent);
    fixture.detectChanges();
    await drainMicrotasks();
    expect(first.setCatalog).toHaveBeenLastCalledWith([]);
    expect(second.setCatalog).toHaveBeenCalledOnce();
    first.emitPending({ ...viewCall, id: 'late', name: 'get_weather' });
    second.emitPending(viewCall);
    fixture.detectChanges();
    await drainMicrotasks();
    expect(first.resolve).toHaveBeenCalledOnce();
    expect(second.resolve).toHaveBeenCalledWith('same', { ok: true, value: { shown: true } });
  });

  it('removes the old executor when tools are withdrawn', async () => {
    const scripted = makeScriptedClientToolAgent();
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', scripted.agent);
    fixture.componentRef.setInput('clientTools', clientToolRegistry);
    fixture.detectChanges();
    await drainMicrotasks();
    fixture.componentRef.setInput('clientTools', undefined);
    fixture.detectChanges();
    scripted.emitPending({ id: 'late', name: 'get_weather', args: { city: 'SF' }, status: 'pending' });
    fixture.detectChanges();
    await drainMicrotasks();
    expect(scripted.setCatalog).toHaveBeenLastCalledWith([]);
    expect(scripted.resolve).not.toHaveBeenCalled();
  });

  it('skips a queued connection if the chat is destroyed before the microtask', async () => {
    const scripted = makeScriptedClientToolAgent();
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', scripted.agent);
    fixture.componentRef.setInput('clientTools', clientToolRegistry);
    fixture.detectChanges();
    fixture.destroy();
    await drainMicrotasks();
    expect(scripted.setCatalog).not.toHaveBeenCalled();
  });

  it('aborts a running handler on replacement without continuing the previous agent', async () => {
    const agent = mockAgent({ commands: ['clientTools'] });
    let running: AbortSignal | undefined;
    const registry = tools({
      wait: action('Wait', z.object({}), (_, { signal }) => {
        running = signal;
        return new Promise<void>(done => signal.addEventListener('abort', () => done(), { once: true }));
      }),
    });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('clientTools', registry);
    fixture.detectChanges();
    await drainMicrotasks();
    agent.pendingClientTools.set([{ id: 'started', name: 'wait', args: {}, status: 'pending' }]);
    fixture.detectChanges();
    await drainMicrotasks();
    expect(running?.aborted).toBe(false);
    fixture.componentRef.setInput('agent', mockAgent());
    fixture.detectChanges();
    await drainMicrotasks();
    expect(running?.aborted).toBe(true);
    expect(agent.fake.clientToolResults).toMatchObject([
      { kind: 'settle', toolCallId: 'started', result: { ok: false } },
    ]);
  });

  it('runs a shared agent’s action once and restores the previous catalog when the latest chat closes', async () => {
    const scripted = makeScriptedClientToolAgent();
    const firstHandler = vi.fn(() => 'first');
    const secondHandler = vi.fn(() => 'second');
    const connect = async (description: string, handler: () => string) => {
      const fixture = TestBed.createComponent(ChatComponent);
      fixture.componentRef.setInput('agent', scripted.agent);
      fixture.componentRef.setInput('clientTools', tools({ run: action(description, z.object({}), handler) }));
      fixture.detectChanges();
      await drainMicrotasks();
      return fixture;
    };
    const first = await connect('First action', firstHandler);
    const second = await connect('Second action', secondHandler);
    scripted.emitPending({ id: 'a', name: 'run', args: {}, status: 'pending' });
    first.detectChanges();
    second.detectChanges();
    await drainMicrotasks();
    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledOnce();

    second.destroy();
    expect(scripted.setCatalog).toHaveBeenLastCalledWith(scripted.setCatalog.mock.calls[0][0]);
    scripted.emitPending({ id: 'b', name: 'run', args: {}, status: 'pending' });
    first.detectChanges();
    await drainMicrotasks();
    expect(firstHandler).toHaveBeenCalledOnce();
    expect(scripted.resolve).toHaveBeenCalledWith('b', { ok: true, value: 'first' });
    first.destroy();
    expect(scripted.setCatalog).toHaveBeenLastCalledWith([]);
  });

  it('keeps a newer connection’s catalog when the previous chat is destroyed', async () => {
    const scripted = makeScriptedClientToolAgent();
    const connect = async () => {
      const fixture = TestBed.createComponent(ChatComponent);
      fixture.componentRef.setInput('agent', scripted.agent);
      fixture.componentRef.setInput('clientTools', clientToolRegistry);
      fixture.detectChanges();
      await drainMicrotasks();
      return fixture;
    };
    const first = await connect();
    const second = await connect();
    first.destroy();
    expect(scripted.setCatalog).toHaveBeenCalledTimes(2);
    second.destroy();
    expect(scripted.setCatalog).toHaveBeenLastCalledWith([]);
  });

  it('resolves a pending function call via the wired executor', async () => {
    const cap = makeFakeCapability();
    let comp!: ChatComponent;
    runInInjectionContext(injector, () => {
      comp = new ChatComponent();
      setSignalInput(comp.clientTools, clientToolRegistry);
      setSignalInput(comp.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    // Let the deferred connect() run (installs the executor effect).
    await drainMicrotasks();

    cap.pending.set([
      { id: 'f1', name: 'get_weather', args: { city: 'SF' }, status: 'running' },
    ]);
    TestBed.flushEffects();
    await drainMicrotasks();

    expect(cap.resolve).toHaveBeenCalledWith('f1', {
      ok: true,
      value: { temp: 70, city: 'SF' },
    });
    void comp;
  });

  it('wires clientToolExecutionGuard into function-tool execution', async () => {
    const cap = makeFakeCapability();
    const store = makeGuardStore();
    let comp!: ChatComponent;
    runInInjectionContext(injector, () => {
      comp = new ChatComponent();
      setSignalInput(comp.clientTools, clientToolRegistry);
      setSignalInput(comp.clientToolExecutionGuard, makeGuard(store));
      setSignalInput(comp.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    await drainMicrotasks();

    cap.pending.set([
      { id: 'guarded-action', name: 'get_weather', args: { city: 'SF' }, status: 'running' },
    ]);
    TestBed.flushEffects();
    await drainMicrotasks(8);

    expect(store.claim).toHaveBeenCalledWith({
      threadId: 'thread-1',
      toolCallId: 'guarded-action',
    });
    expect(store.record).toHaveBeenCalledWith(
      { threadId: 'thread-1', toolCallId: 'guarded-action' },
      { ok: true, value: { temp: 70, city: 'SF' } },
    );
    expect(cap.resolve).toHaveBeenCalledWith('guarded-action', {
      ok: true,
      value: { temp: 70, city: 'SF' },
    });
    void comp;
  });

  it('passes clientToolContinuationPolicy into the coordinator and emits limit diagnostics', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cap = makeFakeCapability();
    const limitEvents: unknown[] = [];
    let comp!: ChatComponent;
    runInInjectionContext(injector, () => {
      comp = new ChatComponent();
      setSignalInput(comp.clientTools, clientToolRegistry);
      setSignalInput(comp.clientToolContinuationPolicy, { maxTurns: 1 });
      comp.clientToolContinuationLimit.subscribe((event) => limitEvents.push(event));
      setSignalInput(comp.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    await drainMicrotasks();

    cap.pending.set([
      { id: 'first', name: 'get_weather', args: { city: 'SF' }, status: 'pending' },
    ]);
    TestBed.flushEffects();
    await drainMicrotasks();
    cap.pending.set([
      { id: 'second', name: 'get_weather', args: { city: 'LA' }, status: 'pending' },
    ]);
    TestBed.flushEffects();
    await drainMicrotasks();

    expect(cap.resolve).toHaveBeenCalledTimes(1);
    expect(limitEvents).toEqual([
      {
        maxTurns: 1,
        attemptedTurn: 2,
        toolCallIds: ['second'],
        toolNames: ['get_weather'],
      },
    ]);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
    void comp;
  });

  it('routes a RenderResultEvent through onClientToolEvent to resolve a pending ask', async () => {
    const cap = makeFakeCapability();
    let comp!: ChatComponent;
    runInInjectionContext(injector, () => {
      comp = new ChatComponent();
      setSignalInput(comp.clientTools, clientToolRegistry);
      setSignalInput(comp.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    await drainMicrotasks();

    cap.pending.set([
      { id: 'a1', name: 'confirm', args: {}, status: 'running' },
    ]);

    // The (events) output from <chat-tool-views> lands here.
    (comp as unknown as { onClientToolEvent: (e: unknown) => void }).onClientToolEvent({
      type: 'result',
      value: { confirmed: true },
      elementKey: 'confirm',
    });

    expect(cap.resolve).toHaveBeenCalledWith('a1', { ok: true, value: { confirmed: true } });
  });

  it('answers the exact ask card, even when a sibling has the same name', async () => {
    @Component({ template: 'Confirm' })
    class Confirm {}
    const calls: ToolCall[] = ['a', 'b'].map(id => ({ id, name: 'confirm', args: {}, status: 'pending' }));
    const agent = mockAgent({
      commands: ['clientTools'],
      messages: [{ id: 'm', role: 'assistant', content: '', toolCallIds: ['a', 'b'] }],
      toolCalls: calls,
    });
    agent.pendingClientTools.set(calls);
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('clientTools', tools({ confirm: ask('Confirm', z.object({}), Confirm) }));
    fixture.detectChanges();
    await fixture.whenStable();
    const cards = fixture.debugElement.queryAll(By.directive(ChatGenerativeUiComponent));
    const answer = (i: number) => cards[i].componentInstance.events.emit({
      type: 'result', elementKey: 'confirm', value: true,
    });
    answer(1);
    expect(agent.fake.clientToolResults.map(result => result.toolCallId)).toEqual(['b']);
    answer(1);
    expect(agent.fake.clientToolResults).toHaveLength(1);
    answer(0);
    expect(agent.fake.clientToolResults.map(result => result.toolCallId)).toEqual(['b', 'a']);
  });

  it('drives action, view, and ask client tools through the coordinator with a scripted agent', async () => {
    const scripted = makeScriptedClientToolAgent();
    let comp!: ChatComponent;
    runInInjectionContext(injector, () => {
      comp = new ChatComponent();
      setSignalInput(comp.clientTools, clientToolRegistry);
      setSignalInput(comp.agent, scripted.agent);
      TestBed.flushEffects();
    });
    await drainMicrotasks();

    expect(scripted.setCatalog).toHaveBeenCalledOnce();

    scripted.emitPending({
      id: 'script-action',
      name: 'get_weather',
      args: { city: 'SF' },
      status: 'pending',
    });
    TestBed.flushEffects();
    await drainMicrotasks();

    expect(scripted.resolve).toHaveBeenCalledWith('script-action', {
      ok: true,
      value: { temp: 70, city: 'SF' },
    });

    scripted.emitPending({
      id: 'script-view',
      name: 'weather_card',
      args: { city: 'LA' },
      status: 'pending',
    });
    TestBed.flushEffects();

    expect(scripted.resolve).toHaveBeenCalledWith('script-view', {
      ok: true,
      value: { shown: true },
    });

    scripted.emitPending({
      id: 'script-ask',
      name: 'confirm',
      args: {},
      status: 'pending',
    });
    (comp as unknown as { onClientToolEvent: (e: unknown) => void }).onClientToolEvent({
      type: 'result',
      value: { confirmed: true },
      elementKey: 'confirm',
    });

    expect(scripted.resolve).toHaveBeenCalledWith('script-ask', {
      ok: true,
      value: { confirmed: true },
    });
  });

  it('is a no-op when no clientTools registry is provided', async () => {
    const cap = makeFakeCapability();
    runInInjectionContext(injector, () => {
      const c = new ChatComponent();
      setSignalInput(c.agent, agentWithClientTools(cap.capability));
      TestBed.flushEffects();
    });
    await drainMicrotasks();
    expect(cap.setCatalog).not.toHaveBeenCalled();
  });
});

describe('ChatComponent — plan steps while a browser view waits', () => {
  let injector: Injector;
  beforeEach(() => {
    TestBed.configureTestingModule({});
    injector = TestBed.inject(Injector);
  });

  const call = (id: string, name: string, status: ToolCall['status'] = 'running'): ToolCall =>
    ({ id, name, args: {}, status } as ToolCall);
  const pendingStep = { label: 'Summarize the results', status: 'pending' as const };

  function setup(toolCalls: ToolCall[], waiting: ToolCall[], plan: unknown = [{ label: 'Check the weather', status: 'completed' }, pendingStep]) {
    const cap = makeFakeCapability();
    cap.pending.set(waiting);
    const agent = agentWithClientTools(cap.capability);
    agent.toolCalls.set(toolCalls);
    agent.messages.set([
      { id: 'u1', role: 'user', content: 'Plan a trip' },
      { id: 'a1', role: 'assistant', content: '', toolCallIds: toolCalls.map((tc) => tc.id) },
    ] as never);
    agent.plan.set(plan as never);
    let trailing!: () => unknown;
    runInInjectionContext(injector, () => {
      const c = new ChatComponent();
      setSignalInput(c.clientTools, clientToolRegistry);
      setSignalInput(c.agent, agent);
      trailing = (c as unknown as { trailingPlan: () => unknown }).trailingPlan;
    });
    return { cap, trailing };
  }

  it('follows the latest message with the pending steps while its ask waits', () => {
    const ask = call('b', 'confirm');
    const { cap, trailing } = setup([call('w', 'get_weather', 'complete'), ask], [ask]);
    expect(trailing()).toEqual({ messageId: 'a1', steps: [pendingStep] });
    // Answered: the browser no longer owes the call.
    cap.pending.set([]);
    expect(trailing()).toBeUndefined();
  });

  it('shows nothing while only a function tool waits, for an older message or without pending steps', () => {
    const fn = call('w', 'get_weather');
    expect(setup([fn, call('b', 'confirm', 'complete')], [fn]).trailing()).toBeUndefined();
    expect(setup([call('w', 'get_weather', 'complete')], [call('old', 'confirm')]).trailing()).toBeUndefined();
    const ask = call('b', 'confirm');
    expect(setup([ask], [ask], [{ label: 'Done', status: 'completed' }]).trailing()).toBeUndefined();
    expect(setup([ask], [ask], null).trailing()).toBeUndefined();
  });
});
