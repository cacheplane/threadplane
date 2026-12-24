import { Atom, AtomRegistry } from 'effect/reactivity';
import { hookRuntime } from './hook-runtime';
import { jsxRuntime } from './primitives';
import { snapshot } from './protocol';

// A trusted adapter around compiler-generated QuickJS factories. The guest
// retains closures and object identity. Only numeric binding IDs reach track.
// Positive IDs address hook exports, negative IDs address deferred formulas.
export const atomBootstrap = `(initial, first, track, local) => {
  "use strict";
  const state=initial, s={}, components=[], formulas=[];
  let slot=0,epoch=0;
  ${hookRuntime}
  ${jsxRuntime}
  // Local values (including arrays) stay in QuickJS. Read a value at the
  // declaration site so handlers and effects capture ordinary snapshots.
  const locals=new Map();
  let nextId=0;
  s.local=(site,inputs,fn)=>{
    if(phase!=="render")return fn(0)[0];
    // Repeated calls to a stateless hook can share the same hook cursor.
    // Pair each declaration site with its occurrence in this render.
    let group=locals.get(site);
    if(!group){group={cells:[]};locals.set(site,group)}
    if(group.epoch!==epoch){group.epoch=epoch;group.index=0}
    const cell=group.cells[group.index++]??={id:nextId++};
    let changes=0;
    for(let i=0;i<inputs.length;i++){
      if(!cell.inputs||!Object.is(inputs[i],cell.inputs[i]))changes|=1<<i;
    }
    if(changes){
      cell.inputs=inputs;
      local(cell.id,inputs.length,changes,()=>{
        const [value,reads]=fn(0);
        cell.value=value;
        return reads;
      });
    }
    return cell.value;
  };
  function bind(name,cell,id=exports.size) {
    s[name]=()=>{ if(phase!=="event") track(id); return cell.value };
  }
  s.derive=(name,fn)=>{
    const cell={fn,changed:0};
    formulas.push(cell);
    bind(name,cell,-formulas.length);
  };
  function append(factory) {
    components.push({fn:factory(s)});
    return String(formulas.length);
  }
  append(first);
  return (index,value)=>{
    if(index===-1)return JSON.stringify(state);
    if(index===-2)return append(value);
    if(index===-3)return JSON.stringify([...clocks.values()]);
    if(index===-5){disposeHooks();return "{}"}
    if(index===-6){
      const cell=components[value];
      cell.value=cell.fn();
      return JSON.stringify(cell.value);
    }
    if(index===-7){
      if(epoch++)render();
      return JSON.stringify(Array.from(exports.values(),cell=>cell.changed??0));
    }
    if(index===-8){
      const cell=formulas[value], next=cell.fn();
      if(!Object.is(cell.value,next)){cell.value=next;cell.changed++}
      return String(cell.changed);
    }
    event(index,value,true);
    return changed?JSON.stringify(state):"";
  };
}`;

type Invoke = (index: number, value: number | string) => string;

/** One registry per isolated guest. All reads and notifications are synchronous. */
export function createAtomGraph() {
  const registry = AtomRegistry.make();
  const bindings = new Map<number, Atom.Atom<number>>();
  const changes = new Map<number, string>();
  const evaluated = new Set<number>(),
    derived = new Set<number>();
  const locals = new Map<number, ReturnType<typeof makeLocal>>();
  // Pull a lazy atom at its declaration. The compute callback borrows a
  // QuickJS handle only during that synchronous read. Never store a handle
  // in the registry or trigger guest evaluation from a scheduled listener.
  function makeLocal(id: number, count: number) {
    const inputs = Array.from({ length: count }, () =>
      Atom.keepAlive(Atom.make(0))
    );
    let run: (() => number) | undefined;
    const output = Atom.keepAlive(
      Atom.readable((get) => {
        if (!run) throw Error('Local outside render');
        const reads = run();
        for (let i = 0; i < count; i++) if (reads & (1 << i)) get(inputs[i]);
        derived.add(-id - 1);
        return reads;
      })
    );
    let version = 0;
    return (changed: number, compute: () => number) => {
      // A new readable has no cached result to invalidate yet.
      if (version++ > 0) {
        for (let i = 0; i < count; i++)
          if (changed & (1 << i)) registry.set(inputs[i], version);
      }
      run = compute;
      try {
        registry.get(output);
      } finally {
        run = undefined;
      }
    };
  }
  function local(
    id: number,
    count: number,
    changed: number,
    compute: () => number
  ) {
    if (
      !Number.isSafeInteger(id) ||
      id < 0 ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 30
    )
      throw Error('Invalid local');
    let read = locals.get(id);
    if (!read) {
      if (locals.size + formulas >= 512) throw Error('Too many formulas');
      read = makeLocal(id, count);
      locals.set(id, read);
    }
    read(changed, compute);
  }
  function resetTrace() {
    evaluated.clear();
    derived.clear();
  }
  let reading: Atom.AtomContext | undefined;
  let formulas = 0,
    components = 0;
  function evaluate<T>(get: Atom.AtomContext, fn: () => T): T {
    const outer = reading;
    reading = get;
    try {
      return fn();
    } finally {
      reading = outer;
    }
  }
  function track(id: number) {
    if (!reading) throw Error('Read outside Atom evaluation');
    const atom = bindings.get(id);
    if (!atom) throw Error('Unbound Atom');
    reading(atom);
  }
  function attach(invoke: Invoke) {
    const initial = snapshot.shape.state.parse(JSON.parse(invoke(-1, 0)));
    const slots = initial.map((value) => Atom.make({ value }));
    // The hook body is one computation so closures have normal JS snapshot
    // semantics. Each export projects an identity version independently.
    const render = Atom.readable((get) => {
      for (const slot of slots) get(slot);
      const versions: unknown = JSON.parse(invoke(-7, 0));
      if (
        !Array.isArray(versions) ||
        versions.length > 512 ||
        !versions.every(Number.isSafeInteger)
      )
        throw Error('Invalid hook exports');
      return versions as number[];
    });
    registry.mount(render);
    registry.get(render).forEach((_, i) => {
      bindings.set(
        i + 1,
        Atom.readable((get) => get(render)[i])
      );
    });
    function append(source?: string) {
      if (source !== undefined) resetTrace();
      if (source !== undefined) {
        const total = Number(invoke(-2, source));
        if (
          !Number.isInteger(total) ||
          total < formulas ||
          total + locals.size > 512
        )
          throw Error('Invalid formula count');
        while (formulas < total) {
          const i = formulas++;
          const atom = Atom.readable((get) =>
            evaluate(get, () => {
              derived.add(i);
              return Number(invoke(-8, i));
            })
          );
          bindings.set(-i - 1, atom);
          registry.mount(atom);
        }
      }
      const i = components++;
      const node = Atom.readable((get) =>
        evaluate(get, () => {
          evaluated.add(i);
          return invoke(-6, i);
        })
      );
      registry.subscribe(node, (json) => changes.set(i, json));
      return registry.get(node);
    }
    return {
      initial: () =>
        '{"state":' + JSON.stringify(initial) + ',"nodes":[' + append() + ']}',
      append,
      trace: () => ({
        slots: slots.length,
        formulas: formulas + locals.size,
        derived: derived.size,
        evaluated: [...evaluated].sort((a, b) => a - b),
      }),
      edit(index: number, value: number) {
        resetTrace();
        changes.clear();
        const result = invoke(index, value);
        if (result) {
          const next = snapshot.shape.state.parse(JSON.parse(result));
          if (next.length !== slots.length) throw Error('Changed hook state');
          Atom.batch(() => {
            slots.forEach((slot, i) => {
              if (!Object.is(registry.get(slot).value, next[i]))
                registry.set(slot, { value: next[i] });
            });
          });
        }
        const indices = [...changes.keys()].sort((a, b) => a - b);
        const state =
          result ||
          JSON.stringify(slots.map((slot) => registry.get(slot).value));
        return (
          '{"state":' +
          state +
          ',"indices":[' +
          indices.join(',') +
          '],"nodes":[' +
          indices.map((i) => changes.get(i)).join(',') +
          ']}'
        );
      },
    };
  }
  return { track, local, attach, dispose: () => registry.dispose() };
}
