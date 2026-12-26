import { Atom, AtomRegistry } from 'effect/reactivity';
import { hookRuntime } from './hook-runtime';
import { jsxRuntime } from './primitives';
import type { InputValue } from './api';
import { snapshot } from './protocol';

// A trusted adapter around compiler-generated QuickJS factories. The guest
// retains closures and object identity. Only numeric binding IDs reach track,
// and only the name of a tag with a file of its own reaches load.
// Positive IDs address hook exports, negative IDs address deferred formulas.
export const atomBootstrap = /* @__PURE__ */ (() => `(initial, first, track, local, given, load) => {
  "use strict";
  const state=initial, s={}, components=[], formulas=[];
  let slot=0,epoch=0,kept;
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
      if(!cell.inputs||!Object.is(read(inputs[i]),cell.inputs[i]))changes|=1<<i;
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
  // JSON.stringify is one step however long it takes, and nothing can stop
  // it. Visit all it will read, also what leaves no trace in its result.
  function weigh(v){
    if(typeof v==="string")read(v);
    else if(v!==null&&typeof v==="object")for(const x of Object.values(v))weigh(x);
  }
  // All that an edit and its drawing change, besides the state.
  const cells=()=>[...hooks,...exports.values(),...formulas,...components];
  append(first);
  return (index,value)=>{
    if(index===-1)return JSON.stringify(state);
    if(index===-2)return append(value);
    if(index===-3)return JSON.stringify([...clocks.values()]);
    if(index===-5){disposeHooks();return "{}"}
    if(index===-6){
      const cell=components[value];
      drawing=value;charts=[];
      cell.value=cell.fn();
      settleTotals(cell);
      weigh(cell.value);
      return JSON.stringify(cell.value);
    }
    if(index===-7){
      if(epoch++)render();
      return JSON.stringify(Array.from(exports.values(),cell=>cell.changed??0));
    }
    if(index===-8){
      const cell=formulas[value], next=cell.fn();
      if(!Object.is(read(next),cell.value)){cell.value=next;cell.changed++}
      return String(cell.changed);
    }
    // The host tries places for a key. Remember where it starts, handlers
    // and clocks included, and go back there after each one.
    if(index===-10){
      kept={state:state.slice(),clocks:[...clocks],cells:cells().map(cell=>({...cell})),totals};
      return "{}";
    }
    if(index===-9){
      state.splice(0,state.length,...kept.state);
      clocks.clear();
      for(const [id,entry] of kept.clocks)clocks.set(id,entry);
      totals=kept.totals;
      epoch++;
      cells().forEach((cell,i)=>{
        const old=kept.cells[i];
        // Whatever shows a value drawn since has to be drawn again.
        if(cell.changed!==old.changed)old.changed=Math.max(epoch,cell.changed+1);
        Object.assign(cell,old);
      });
      return JSON.stringify(state);
    }
    if(index===-11)return JSON.stringify(totals);
    asked=undefined;
    event(index,value,true);
    return changed?JSON.stringify(state):"";
  };
}`)();

/** A string is the source of the next component, an object an edit of a text. */
type Invoke = (index: number, value: InputValue | string) => string;

/** One registry per isolated guest. All reads and notifications are synchronous. */
export function createAtomGraph() {
  const registry = AtomRegistry.make();
  const bindings = new Map<number, Atom.Atom<number>>();
  // What each component shows now, and what it did before the edit.
  const shown: string[] = [];
  let before: string[] = [];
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
      registry.subscribe(node, (json) => (shown[i] = json));
      return (shown[i] = registry.get(node));
    }
    function draw(state: string) {
      const next = snapshot.shape.state.parse(JSON.parse(state));
      if (next.length !== slots.length) throw Error('Changed hook state');
      Atom.batch(() => {
        slots.forEach((slot, i) => {
          if (!Object.is(registry.get(slot).value, next[i]))
            registry.set(slot, { value: next[i] });
        });
      });
    }
    return {
      /** Start to try places from what is shown now. */
      keep() {
        before = shown.slice();
        invoke(-10, 0);
      },
      /** Take back the last try. What it drew stays until the next. */
      undo: () => void invoke(-9, 0),
      /** Show again what `keep` found. */
      restore() {
        draw(invoke(-9, 0));
        // Drawing may have started a clock over.
        invoke(-9, 0);
      },
      initial: () =>
        '{"state":' + JSON.stringify(initial) + ',"nodes":[' + append() + ']}',
      append,
      totals: () => invoke(-11, 0),
      trace: () => ({
        slots: slots.length,
        formulas: formulas + locals.size,
        derived: derived.size,
        evaluated: [...evaluated].sort((a, b) => a - b),
      }),
      /** With `tried` a try, taken back undrawn if its state is in there. */
      edit(index: number, value: InputValue, tried?: Set<string>) {
        resetTrace();
        if (!tried) before = shown.slice();
        const result = invoke(index, value);
        if (tried?.has(result)) {
          if (result) invoke(-9, 0);
          return '';
        }
        tried?.add(result);
        if (result) draw(result);
        const indices = [...shown.keys()].filter((i) => shown[i] !== before[i]);
        const state =
          result ||
          JSON.stringify(slots.map((slot) => registry.get(slot).value));
        return (
          '{"state":' +
          state +
          ',"indices":[' +
          indices.join(',') +
          '],"nodes":[' +
          indices.map((i) => shown[i]).join(',') +
          ']}'
        );
      },
    };
  }
  return { track, local, attach, dispose: () => registry.dispose() };
}
