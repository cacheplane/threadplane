import {
  applyEdit,
  fitRanges,
  settle,
  type RawUpdate,
  type SettleMemory,
} from './settle';
import { createAtomGraph } from './atom-runtime';
import { clock, limits } from './clock';
import { guest } from './guest-text';
import { inlineVariant } from './inline';
import { jsLiteral } from './js-literal';
import type { PartTag } from './parts';
import type { InputValue } from './api';
import external from '@jitl/quickjs-wasmfile-release-sync';
import {
  newVariant,
  newQuickJSWASMModuleFromVariant,
  type QuickJSHandle,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import {
  acceptsInput,
  checkpoint,
  clocks,
  type Checkpoint,
  appended,
  maxProgramSize,
  programLength,
  validTransition,
  type EarlyControl,
  candidateUpdate,
  type Rejection,
  type Stall,
  mergeUpdate,
  program,
  snapshot,
  type Frame,
  type Program,
  totals,
  type Totals,
  type Update,
} from './protocol';

// All of an answer together. A page draws this in a moment.
const tooLarge =
  'Frame too large: all that an answer draws and keeps is at most 65,536 characters of data. Draw fewer shapes, or many of them as one path';

function stage(
  module: QuickJSWASMModule,
  next: Program,
  state: Checkpoint['state'],
  given: Totals,
  /** When the page stops waiting for all that is under way. */
  latest: () => number
) {
  const runtime = module.newRuntime();
  runtime.setMemoryLimit(4 * 1024 * 1024);
  runtime.setMaxStackSize(256 * 1024);
  let steps = 0;
  let deadline = 0;
  let stopped = '';
  function allow(limit: { steps: number; ms: number }) {
    steps = limit.steps;
    deadline = Math.min(clock.now() + limit.ms, latest());
    stopped = '';
  }
  /** The work of one more event, within the time of the one under way. */
  function again() {
    if (clock.now() >= deadline) throw Error('Guest event failed (deadline exceeded)');
    steps = limits.event.steps;
  }
  allow(limits.start);
  runtime.setInterruptHandler(() => {
    steps -= 10_000;
    if (steps < 0) stopped = ' (QuickJS work limit exceeded)';
    else if (clock.now() >= deadline) stopped = ' (QuickJS deadline exceeded)';
    return !!stopped;
  });
  const context = runtime.newContext();
  const said = (thrown: QuickJSHandle) =>
    thrown.consume((error) =>
      context
        .getProp(error, 'message')
        .consume((text) => context.getString(text).slice(0, 200))
    );
  // The guest's own words say why, for whoever checks an answer. They are the
  // cause as well, by themselves. A browser's worker reports neither.
  const failure = (message: string, thrown: QuickJSHandle) => {
    const cause = said(thrown);
    return Error(message + (stopped || (cause && ': ' + cause)), { cause });
  };
  const graph = next.atoms ? createAtomGraph() : undefined;
  function startAtoms() {
    const factory = context.evalCode(
      `(track,local,load)=>(${guest.atoms})(${jsLiteral(state)},(${
        next.source
      }),track,local,${jsLiteral(given)},load)`
    );
    if (factory.error) return factory;
    const read = context.newFunction('track', (id) => {
      graph?.track(context.getNumber(id));
    });
    const local = context.newFunction(
      'local',
      (id, count, changed, compute) => {
        graph?.local(
          context.getNumber(id),
          context.getNumber(count),
          context.getNumber(changed),
          () => {
            const result = context.callFunction(compute, context.undefined);
            if (result.error) throw Error(said(result.error));
            return result.value.consume((v) => context.getNumber(v));
          }
        );
      }
    );
    // The code of a tag with a file of its own, when the program first draws
    // one. A guest that replaces this one asks again for what it draws.
    const load = context.newFunction('load', (name) => {
      const tag = context.getString(name);
      if (!Object.hasOwn(guest.parts, tag)) throw Error('Unknown part');
      return context.evalCode(guest.parts[tag as PartTag]);
    });
    try {
      return context.callFunction(
        factory.value,
        context.undefined,
        read,
        local,
        load
      );
    } finally {
      load.dispose();
      local.dispose();
      read.dispose();
      factory.value.dispose();
    }
  }
  function start() {
    const ready = context.evalCode(guest.work);
    if (ready.error) return ready;
    ready.value.dispose();
    if (graph) return startAtoms();
    return context.evalCode(
      next.selective
        ? `(${next.hooks ? guest.hooks : guest.selective})(${jsLiteral(
            state
          )},(${next.source}))`
        : `(${next.source})(${jsLiteral(state)})`
    );
  }
  const evaluated = start();
  if (evaluated.error) {
    graph?.dispose();
    const error = failure('Program evaluation failed', evaluated.error);
    context.dispose();
    runtime.dispose();
    throw error;
  }
  const dispatch = evaluated.value;
  let frameSize = 0;
  const nodeSizes: number[] = [];
  function factory(source: string) {
    const arg = context.evalCode(`"use strict"; (${source})`);
    if (arg.error) {
      arg.error.dispose();
      throw Error('Invalid component factory');
    }
    return arg.value;
  }
  function invoke(index: number, value: InputValue | string) {
    if (!graph) allow(limits.event);
    // Only the compiler's own source is evaluated. What a person typed goes
    // in as the value it is.
    const arg =
      typeof value === 'number'
        ? context.newNumber(value)
        : typeof value === 'string'
        ? factory(value)
        : context.newString(
            JSON.stringify([value.item, value.enter ? null : value.text])
          );
    const key = context.newNumber(index);
    try {
      const result = context.callFunction(
        dispatch,
        context.undefined,
        key,
        arg
      );
      if (result.error) throw failure('Guest event failed', result.error);
      try {
        if (context.typeof(result.value) !== 'string')
          throw Error('Expected serialized frame');
        const json = context.getString(result.value);
        // A patch has at most 32 two-digit indices plus delimiters.
        if (
          json.length >
          (next.selective && (index >= 0 || index === -4) ? 65536 + 128 : 65536)
        )
          throw Error(tooLarge);
        return json;
      } finally {
        result.value.dispose();
      }
    } finally {
      key.dispose();
      arg.dispose();
    }
  }
  let atoms:
    | ReturnType<ReturnType<typeof createAtomGraph>['attach']>
    | undefined;
  const readTotals = () => totals.parse(JSON.parse(atoms?.totals() ?? '[]'));
  return {
    trace: () => atoms?.trace(),
    totals() {
      allow(limits.event);
      return readTotals();
    },
    clocks() {
      allow(limits.event);
      if (!next.hooks) return [];
      return clocks.parse(JSON.parse(invoke(-3, 0)));
    },
    render(
      revision: number,
      index = -1,
      value: InputValue = 0,
      previous?: Frame['nodes']
    ) {
      allow(limits.event);
      if (graph) atoms = graph.attach(invoke);
      let json = atoms ? atoms.initial() : invoke(index, value);
      const raw = JSON.parse(json);
      if (fitRanges(raw.nodes, previous)) json = JSON.stringify(raw);
      if (json.length > 65536) throw Error(tooLarge);
      frameSize = json.length;
      const data = snapshot.parse(raw);
      if (next.selective) nodeSizes[0] = JSON.stringify(raw.nodes[0]).length;
      if (data.nodes.length !== revision) throw Error('Unexpected node count');
      return { state: data.state, frame: { revision, nodes: data.nodes } };
    },
    edit(
      previous: Frame,
      index: number,
      value: InputValue,
      memory: SettleMemory,
      before: Checkpoint['state'],
      set: Totals
    ) {
      allow(limits.event);
      let json = atoms
        ? applyEdit(atoms, previous.nodes[index], index, value, again)
        : invoke(index, value);
      if (!json) {
        const patch = { revision: previous.revision, indices: [], nodes: [] };
        return { frame: previous, state: before, patch, totals: set };
      }
      if (json.length > 65536 + 128) throw Error(tooLarge);
      const raw = JSON.parse(json) as RawUpdate;
      if (atoms) {
        const send = atoms;
        const moved = settle(raw, previous, memory, index, value, (n, code) =>
          JSON.parse(send.edit(n, code))
        );
        if (moved) json = JSON.stringify(raw);
      }
      const shown = raw.indices.map((i) => previous.nodes[i]);
      if (fitRanges(raw.nodes, shown)) json = JSON.stringify(raw);
      if (json.length > 65536 + 128) throw Error(tooLarge);
      const { state, indices, nodes } = candidateUpdate.parse(raw);
      const patch = { revision: previous.revision, indices, nodes };
      const frame = mergeUpdate(previous, patch);
      // The patch already contains the serialized state and changed nodes.
      // Add retained nodes and separators. Cache a node's size only when
      // needed, so a long drag never reserializes every changing chart.
      frameSize =
        json.length - ',"indices":'.length - JSON.stringify(indices).length;
      frameSize += previous.nodes.length - Math.max(1, indices.length);
      let cursor = 0;
      for (let i = 0; i < previous.nodes.length; i++) {
        if (indices[cursor] === i) {
          nodeSizes[i] = 0;
          cursor++;
        } else {
          nodeSizes[i] ||= JSON.stringify(previous.nodes[i]).length;
          frameSize += nodeSizes[i];
        }
      }
      if (frameSize > 65536) throw Error(tooLarge);
      let conflictIndex: number | undefined;
      for (const [i, node] of nodes.entries()) {
        if (
          (node.type !== 'slider' && node.type !== 'select') ||
          acceptsInput(node, node.value)
        )
          continue;
        // Only an unchanged dependent value falling outside its new domain
        // can be retried. Invalid edits to the source control stay fatal.
        const target = indices[i];
        const prior = previous.nodes[target];
        if (
          target === index ||
          !('value' in prior) ||
          prior.value !== node.value
        )
          throw Error('Invalid control value');
        conflictIndex ??= target;
      }
      if (conflictIndex !== undefined) return { conflictIndex };
      return { frame, state, patch, totals: readTotals() };
    },
    memoryUsage() {
      const usage = runtime.computeMemoryUsage();
      try {
        return Number(
          context
            .getProp(usage, 'memory_used_size')
            .consume((handle) => context.getNumber(handle))
        );
      } finally {
        usage.dispose();
      }
    },
    append(p: Program, previous?: Frame['nodes']) {
      allow(limits.event);
      let json = atoms ? atoms.append(p.source) : invoke(-2, p.source);
      const node = JSON.parse(json);
      if (fitRanges([node], [previous?.[p.revision - 1]]))
        json = JSON.stringify(node);
      // Inserting one serialized node adds exactly one comma to the snapshot.
      frameSize += 1 + json.length;
      if (next.selective) nodeSizes.push(json.length);
      if (frameSize > 65536) throw Error(tooLarge);
      return appended.parse({ revision: p.revision, node }).node;
    },
    dispose() {
      graph?.dispose();
      allow(limits.event);
      if (next.hooks) {
        try {
          invoke(-5, 0);
        } catch (error) {
          if (error instanceof WebAssembly.RuntimeError) throw error;
        }
      }
      dispatch.dispose();
      context.dispose();
      runtime.dispose();
    },
  };
}

// Once the hook is complete the full factory also renders control zero.
function completedHook(first: Program, second: Program) {
  const { continuation, ...append } = second;
  delete append.controlCount;
  if (!first.early || !continuation) throw Error('Invalid hook continuation');
  const init: Program = { ...first, early: undefined, source: continuation };
  return { init, append };
}

function controlValue(node: EarlyControl) {
  switch (node.type) {
    case 'toggle':
      return node.value === 1;
    case 'select':
      return node.options[node.value];
    case 'slider':
      return node.value;
  }
}
function restoreControl(
  node: EarlyControl,
  value: Checkpoint['state'][number]
) {
  const encoded =
    node.type === 'select' && typeof value === 'string'
      ? node.options.indexOf(value)
      : node.type === 'toggle' && typeof value === 'boolean'
      ? Number(value)
      : value;
  if (typeof encoded !== 'number' || !acceptsInput(node, encoded))
    throw Error('Invalid restored control');
  const restored = { ...node, value: encoded } as EarlyControl;
  if (controlValue(restored) !== value)
    throw Error('Incompatible control state');
  return restored;
}

/** One answer owns its guest. Only validated data slots survive replacement. */
function open(module: QuickJSWASMModule) {
  let active: ReturnType<typeof stage> | undefined;
  let frame: Frame | undefined;
  let state: Checkpoint['state'] = [];
  let set: Totals = [];
  let closed = false;
  let until = Infinity;
  const latest = () => until;
  const accepted: Program[] = [];
  const previewing = () => typeof accepted[0]?.early === 'object';
  let evaluated: number[] = [];
  const memory: SettleMemory = { wanted: new Map() };
  let size = 0;
  // What the client still shows of an answer that is being restored.
  let retained: Frame['nodes'] | undefined;
  function dispose() {
    closed = true;
    active?.dispose();
    active = undefined;
    accepted.length = 0;
    state = [];
    set = [];
    frame = undefined;
  }
  // An append or edit may have mutated the guest. Only replay previously
  // accepted factories, from a fresh context and the last validated slots.
  function current() {
    if (active) return active;
    if (closed || !accepted.length) throw Error('Missing guest');
    const copy = stage(module, accepted[0], state, set, latest);
    try {
      const replay = copy.render(1, undefined, undefined, frame?.nodes);
      for (const p of accepted.slice(1))
        replay.frame.nodes.push(copy.append(p, frame?.nodes));
      if (
        JSON.stringify(replay.frame.nodes) !== JSON.stringify(frame?.nodes) ||
        JSON.stringify(replay.state) !== JSON.stringify(state)
      )
        throw Error('Guest changed during replay');
      active = copy;
      return copy;
    } catch (error) {
      copy.dispose();
      throw error;
    }
  }
  function edit(
    revision: number,
    index: number,
    value: InputValue,
    wait = limits.replyMs,
    tick = false
  ) {
    const node = frame?.nodes[index];
    if (
      !frame ||
      closed ||
      revision !== frame?.revision ||
      (tick
        ? !accepted[0]?.hooks || !Number.isSafeInteger(value)
        : !acceptsInput(node, value))
    )
      throw Error('Invalid input');
    until = clock.now() + wait * limits.undo;
    try {
      if (previewing()) {
        if (tick || !node || !('value' in node))
          throw Error('Unexpected preview event');
        const indices = node.value === value ? [] : [index];
        const control = { ...node, value } as EarlyControl;
        const patch = {
          revision,
          indices,
          nodes: indices.length ? [control] : [],
        };
        state[index] = controlValue(control);
        evaluated = indices;
        frame = mergeUpdate(frame, patch);
        return { frame, message: patch };
      }
      if (accepted[0]?.selective) {
        const result = current().edit(frame, index, value, memory, state, set);
        if (result.conflictIndex !== undefined) {
          active?.dispose();
          active = undefined;
          current();
          const message: Rejection = {
            type: 'rejected',
            revision,
            index,
            conflictIndex: result.conflictIndex,
          };
          return { frame, message };
        }
        frame = result.frame;
        state = result.state;
        set = result.totals;
        return { frame, message: result.patch };
      }
      const result = current().render(revision, index, value);
      state = result.state;
      frame = result.frame;
      return { frame, message: frame };
    } catch (error) {
      // The edit led somewhere that cannot be drawn: a coordinate off the
      // page, an empty label, a division by zero. That is no reason to take
      // the answer away. Go back to the last state that was on screen, in a
      // fresh guest, and say the edit was undone.
      if (
        accepted[0]?.selective &&
        !(error instanceof WebAssembly.RuntimeError)
      ) {
        active?.dispose();
        active = undefined;
        memory.wanted.clear();
        try {
          current();
        } catch {
          dispose();
          throw error;
        }
        if (tick) {
          const message: Stall = { type: 'stalled', revision };
          return { frame, message };
        }
        const message: Rejection = { type: 'rejected', revision, index };
        return { frame, message };
      }
      dispose();
      throw error;
    } finally {
      until = Infinity;
    }
  }
  return {
    trace: () =>
      previewing()
        ? {
            preview: true as const,
            slots: accepted.length,
            formulas: 0,
            derived: 0,
            evaluated,
          }
        : current().trace(),
    clocks: () => (previewing() ? [] : current().clocks()),
    tick(revision: number, id: number, wait?: number) {
      return edit(revision, -4, id, wait, true).message;
    },
    checkpoint() {
      if (!frame || closed) throw Error('Missing frame');
      return checkpoint.parse({
        version: 1,
        revision: frame.revision,
        state,
        ...(set.length ? { totals: set } : {}),
      });
    },
    restore(data: unknown, programs: Program[], shown?: Frame): Frame {
      if (closed || frame) throw Error('Restore requires a fresh guest');
      const saved = checkpoint.parse(data);
      if (programs.length !== saved.revision) throw Error('Incomplete replay');
      try {
        state = saved.state.slice();
        set = saved.totals ?? [];
        retained = shown?.nodes;
        let prefixSize = 0;
        if (programs[0]?.early === true && programs.length > 1) {
          const first = program.parse(programs[0]);
          const { init, append } = completedHook(
            first,
            program.parse(programs[1])
          );
          prefixSize = first.source.length;
          if (
            prefixSize + init.source.length + append.source.length >
            maxProgramSize
          )
            throw Error('Program too large');
          programs = [init, append, ...programs.slice(2)];
        }
        let restored = this.install(programs[0]);
        size += prefixSize;
        for (const p of programs.slice(1)) restored = this.install(p);
        if (
          (previewing() && state.length !== accepted.length) ||
          JSON.stringify(state) !== JSON.stringify(saved.state) ||
          JSON.stringify(active?.totals() ?? []) !== JSON.stringify(set)
        )
          throw Error('State changed during replay');
        return restored;
      } catch (error) {
        dispose();
        throw error;
      } finally {
        retained = undefined;
      }
    },
    install(data: Program): Frame {
      const next = program.parse(data);
      if (closed || next.revision !== (frame?.revision ?? 0) + 1)
        throw Error('Unexpected revision');
      if (next.kind !== 'full' && !validTransition(accepted.at(-1), next))
        throw Error('Missing or unexpected continuation');
      if (typeof next.early === 'object') {
        // Only validated literal controls may run before the hook is
        // complete. The worker owns the semantic state during this phase.
        if (size + programLength(next) > maxProgramSize)
          throw Error('Program too large');
        const i = accepted.length;
        const node =
          i < state.length ? restoreControl(next.early, state[i]) : next.early;
        const nodes = [...(frame?.nodes ?? []), node];
        const values =
          i === state.length ? [...state, controlValue(node)] : state;
        if (JSON.stringify({ nodes, state: values }).length > 65536)
          throw Error(tooLarge);
        state = values;
        frame = { revision: next.revision, nodes };
        size += programLength(next);
        evaluated = [i];
        accepted.push(next);
        return frame;
      }
      if (next.kind === 'append') {
        if (!accepted.length || !frame) throw Error('Missing bootstrap');
        if (size + programLength(next) > maxProgramSize)
          throw Error('Program too large');
        if (next.continuation) {
          // Keep all visible controls until every binding has been checked.
          const { init, append } = completedHook(accepted[0], next);
          const rest = accepted
            .slice(1)
            .map((p) => ({ ...p, early: undefined }));
          const candidate = stage(module, init, state, set, latest);
          let result: ReturnType<typeof candidate.render>;
          let node: Frame['nodes'][number];
          try {
            result = candidate.render(1);
            for (const p of rest) result.frame.nodes.push(candidate.append(p));
            if (
              state.some(
                (v, i) => i < accepted.length && v !== result.state[i]
              ) ||
              JSON.stringify(result.frame.nodes) !== JSON.stringify(frame.nodes)
            )
              throw Error('Changed early control');
            node = candidate.append(append, retained);
          } catch (error) {
            candidate.dispose();
            throw error;
          }
          const prior = active;
          active = candidate;
          state = result.state;
          frame = { revision: next.revision, nodes: [...frame.nodes, node] };
          size += programLength(next);
          accepted.splice(0, accepted.length, init, ...rest, append);
          prior?.dispose();
          return frame;
        }
        try {
          const node = current().append(next, retained);
          frame = { revision: next.revision, nodes: [...frame.nodes, node] };
          size += next.source.length;
          accepted.push(next);
          return frame;
        } catch (error) {
          active?.dispose();
          active = undefined;
          throw error;
        }
      }
      if (accepted.length) throw Error('Cannot replace incremental program');
      const candidate = stage(module, next, state, set, latest);
      let result: ReturnType<typeof candidate.render>;
      try {
        result = candidate.render(
          next.revision,
          undefined,
          undefined,
          retained
        );
        if (
          frame?.nodes.some(
            (node, i) => node.type !== result.frame.nodes[i].type
          )
        )
          throw Error('Changed primitive');
      } catch (error) {
        candidate.dispose();
        throw error;
      }
      active?.dispose();
      active = candidate;
      state = result.state;
      frame = result.frame;
      if (next.kind === 'init') {
        accepted.push(next);
        size = next.source.length;
      }
      return frame;
    },
    input(revision: number, index: number, value: InputValue) {
      return edit(revision, index, value).frame;
    },
    inputMessage(
      revision: number,
      index: number,
      value: InputValue,
      /** How long the page waits for the reply. */
      wait?: number
    ): Frame | Update | Rejection | Stall {
      return edit(revision, index, value, wait).message;
    },
    memoryUsage() {
      return previewing() ? 0 : current().memoryUsage();
    },
    dispose,
  };
}

export async function createRuntime(
  wasmModule?: WebAssembly.Module,
  compact = false
) {
  if (compact && !wasmModule) throw Error('Missing compact module');
  const wasmMemory = compact
    ? new WebAssembly.Memory({ initial: 128, maximum: 32768 })
    : undefined;
  const module = await newQuickJSWASMModuleFromVariant(
    wasmModule
      ? newVariant(external, { wasmModule, wasmMemory })
      : await inlineVariant()
  );
  if (compact && module.getWasmMemory() !== wasmMemory)
    throw Error('Unexpected QuickJS memory');
  return {
    open: () => open(module),
    wasmBytes: () => module.getWasmMemory().buffer.byteLength,
  };
}
