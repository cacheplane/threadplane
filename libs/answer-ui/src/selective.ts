// Fixed host-authored QuickJS bootstrap. Only compiled factories travel over
// the wire. Each answer owns its own scope, state and dependency graph.
import { hookRuntime } from './hook-runtime';
function bootstrap(hooks: boolean) {
  return `(initial, first) => {
  "use strict";
  const state = initial;
  const calculations = [];
  const components = [];
  let slot = 0, epoch = 0, reading, visit = 0;

  function bind(name, cell) {
    s[name] = () => {
      if (reading && cell.visit !== visit) {
        cell.visit = visit;
        reading.push(cell);
      }
      return cell.value;
    };
  }

  function evaluate(cell) {
    reading = cell.deps;
    reading.length = 0;
    visit++;
    const result = cell.fn();
    reading = undefined;
    if (!Object.is(result, cell.value)) cell.changed = epoch;
    cell.value = result;
  }

  function tracked(fn) {
    const cell = {fn, deps: []};
    evaluate(cell);
    return cell;
  }

  const s = {
    useState(name, seed) {
      const key = slot++;
      if (key >= state.length) state.push(seed);
      const cell = {value: state[key]};
      bind(name, cell);
      s["set_" + name] = value => {
        if (!Object.is(cell.value, value)) {
          state[key] = cell.value = value;
          cell.changed = epoch;
        }
      };
    },
    derive(name, fn) {
      const cell = tracked(fn);
      calculations.push(cell);
      bind(name, cell);
    }
  };

  function append(factory) {
    const component = tracked(factory(s));
    const node = component.value;
    if (["slider", "select", "toggle"].includes(node.type) && typeof node.onChange !== "function")
      throw Error("Missing change handler");
    components.push(component);
    return node;
  }

  function dirty(dep) { return dep.changed === epoch; }
  ${hooks ? hookRuntime + 's.local=(_,inputs,fn)=>fn(0)[0];' : ''}
  append(first);
  return (index, value) => {
    ${
      hooks
        ? `if(index===-3)return JSON.stringify([...clocks.values()]);
    if(index===-5){disposeHooks();return "{}"}`
        : ''
    }
    if (index === -2) return JSON.stringify(append(value));
    if (index === -1) return JSON.stringify({state, nodes: components.map(c => c.value)});
    epoch++;
    ${
      hooks ? 'event(index,value);' : 'components[index].value.onChange(value);'
    }
    // The compiler permits references to earlier declarations only. This
    // registration order is topological, including late formula blocks.
    for (const cell of calculations) {
      if (cell.deps.some(dirty)) evaluate(cell);
    }
    const indices = [], nodes = [];
    for (let i = 0; i < components.length; i++) {
      const cell = components[i];
      if (!cell.deps.some(dirty)) continue;
      evaluate(cell);
      indices.push(i);
      nodes.push(cell.value);
    }
    return JSON.stringify({state, indices, nodes});
  };
}`;
}
export const selectiveBootstrap = /* @__PURE__ */ bootstrap(false);
export const hookBootstrap = /* @__PURE__ */ bootstrap(true);
