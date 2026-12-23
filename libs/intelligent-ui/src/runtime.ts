import { selectiveBootstrap, hookBootstrap } from './selective';
import { atomBootstrap, createAtomGraph } from './atom-runtime';
import { clock } from './clock';
import { inlineVariant } from './inline';
import { jsLiteral } from './js-literal';
import external from '@jitl/quickjs-wasmfile-release-sync';
import {
  newVariant,
  newQuickJSWASMModuleFromVariant,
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
  mergeUpdate,
  program,
  snapshot,
  type Frame,
  type Program,
  type Update,
} from './protocol';

function stage(
  module: QuickJSWASMModule,
  next: Program,
  state: Checkpoint['state']
) {
  const runtime = module.newRuntime();
  runtime.setMemoryLimit(4 * 1024 * 1024);
  runtime.setMaxStackSize(256 * 1024);
  let deadline = clock.now() + 100;
  let interrupted = false;
  runtime.setInterruptHandler(() => {
    interrupted = clock.now() >= deadline;
    return interrupted;
  });
  const failure = (message: string) =>
    Error(interrupted ? message + ' (QuickJS deadline exceeded)' : message);
  const context = runtime.newContext();
  const graph = next.atoms ? createAtomGraph() : undefined;
  function startAtoms() {
    const factory = context.evalCode(
      `(track,local)=>(${atomBootstrap})(${jsLiteral(state)},(${
        next.source
      }),track,local)`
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
            if (result.error) {
              result.error.dispose();
              throw Error('Local calculation failed');
            }
            return result.value.consume((v) => context.getNumber(v));
          }
        );
      }
    );
    try {
      return context.callFunction(
        factory.value,
        context.undefined,
        read,
        local
      );
    } finally {
      local.dispose();
      read.dispose();
      factory.value.dispose();
    }
  }
  const evaluated = graph
    ? startAtoms()
    : context.evalCode(
        next.selective
          ? `(${
              next.hooks ? hookBootstrap : selectiveBootstrap
            })(${jsLiteral(state)},(${next.source}))`
          : `(${next.source})(${jsLiteral(state)})`
      );
  if (evaluated.error) {
    graph?.dispose();
    evaluated.error.dispose();
    context.dispose();
    runtime.dispose();
    throw failure('Program evaluation failed');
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
  function invoke(index: number, value: number | string) {
    if (!graph) deadline = clock.now() + 50;
    const arg =
      typeof value === 'number' ? context.newNumber(value) : factory(value);
    const key = context.newNumber(index);
    try {
      const result = context.callFunction(
        dispatch,
        context.undefined,
        key,
        arg
      );
      if (result.error) {
        result.error.dispose();
        throw failure('Guest event failed');
      }
      try {
        if (context.typeof(result.value) !== 'string')
          throw Error('Expected serialized frame');
        const json = context.getString(result.value);
        // A patch has at most 32 two-digit indices plus delimiters.
        if (
          json.length >
          (next.selective && (index >= 0 || index === -4) ? 65536 + 128 : 65536)
        )
          throw Error('Frame too large');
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
  return {
    trace: () => atoms?.trace(),
    clocks() {
      deadline = clock.now() + 50;
      return next.hooks ? clocks.parse(JSON.parse(invoke(-3, 0))) : [];
    },
    render(revision: number, index = -1, value = 0) {
      deadline = clock.now() + 50;
      if (graph) atoms = graph.attach(invoke);
      const json = atoms ? atoms.initial() : invoke(index, value);
      if (json.length > 65536) throw Error('Frame too large');
      frameSize = json.length;
      const raw = JSON.parse(json);
      const data = snapshot.parse(raw);
      if (next.selective) nodeSizes[0] = JSON.stringify(raw.nodes[0]).length;
      if (data.nodes.length !== revision) throw Error('Unexpected node count');
      return { state: data.state, frame: { revision, nodes: data.nodes } };
    },
    edit(previous: Frame, index: number, value: number) {
      deadline = clock.now() + 50;
      const json = atoms ? atoms.edit(index, value) : invoke(index, value);
      if (json.length > 65536 + 128) throw Error('Frame too large');
      const { state, indices, nodes } = candidateUpdate.parse(JSON.parse(json));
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
      if (frameSize > 65536) throw Error('Frame too large');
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
      return { frame, state, patch };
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
    append(p: Program) {
      deadline = clock.now() + 50;
      const json = atoms ? atoms.append(p.source) : invoke(-2, p.source);
      // Inserting one serialized node adds exactly one comma to the snapshot.
      frameSize += 1 + json.length;
      if (next.selective) nodeSizes.push(json.length);
      if (frameSize > 65536) throw Error('Frame too large');
      return appended.parse({ revision: p.revision, node: JSON.parse(json) })
        .node;
    },
    dispose() {
      graph?.dispose();
      deadline = clock.now() + 50;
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
  let closed = false;
  const accepted: Program[] = [];
  const previewing = () => typeof accepted[0]?.early === 'object';
  let evaluated: number[] = [];
  let size = 0;
  function dispose() {
    closed = true;
    active?.dispose();
    active = undefined;
    accepted.length = 0;
    state = [];
    frame = undefined;
  }
  // An append or edit may have mutated the guest. Only replay previously
  // accepted factories, from a fresh context and the last validated slots.
  function current() {
    if (active) return active;
    if (closed || !accepted.length) throw Error('Missing guest');
    const copy = stage(module, accepted[0], state);
    try {
      const replay = copy.render(1);
      for (const p of accepted.slice(1))
        replay.frame.nodes.push(copy.append(p));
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
  function edit(revision: number, index: number, value: number, tick = false) {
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
        const result = current().edit(frame, index, value);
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
        return { frame, message: result.patch };
      }
      const result = current().render(revision, index, value);
      state = result.state;
      frame = result.frame;
      return { frame, message: frame };
    } catch (error) {
      dispose();
      throw error;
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
    clocks() {
      return previewing() ? [] : current().clocks();
    },
    tick(revision: number, id: number) {
      return edit(revision, -4, id, true).message;
    },
    checkpoint() {
      if (!frame || closed) throw Error('Missing frame');
      return checkpoint.parse({ version: 1, revision: frame.revision, state });
    },
    restore(data: unknown, programs: Program[]): Frame {
      if (closed || frame) throw Error('Restore requires a fresh guest');
      const saved = checkpoint.parse(data);
      if (programs.length !== saved.revision) throw Error('Incomplete replay');
      try {
        state = saved.state.slice();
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
          JSON.stringify(state) !== JSON.stringify(saved.state)
        )
          throw Error('State changed during replay');
        return restored;
      } catch (error) {
        dispose();
        throw error;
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
          throw Error('Frame too large');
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
          const candidate = stage(module, init, state);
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
            node = candidate.append(append);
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
          const node = current().append(next);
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
      const candidate = stage(module, next, state);
      let result: ReturnType<typeof candidate.render>;
      try {
        result = candidate.render(next.revision);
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
    input(revision: number, index: number, value: number) {
      return edit(revision, index, value).frame;
    },
    inputMessage(
      revision: number,
      index: number,
      value: number
    ): Frame | Update | Rejection {
      return edit(revision, index, value).message;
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
