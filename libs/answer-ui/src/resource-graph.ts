import type { AnswerUiNode } from './api.js';
import type { Interpreter } from './effects.js';

type Resource = Extract<AnswerUiNode, { type: 'resource' }>;

/** Loads a resource from numeric arguments and the dependency results its host permits. */
export interface ResourceHandler<T = unknown> {
  /** Only these host results may flow into the loader. */
  allowedInputs?: readonly string[];
  load(
    args: readonly number[],
    signal: AbortSignal,
    inputs: ReadonlyMap<string, unknown>
  ): Promise<T>;
}

type Result =
  | { ok: true; value: unknown }
  | { ok: false; failedResource: string };
type Entry = {
  key: string;
  parents: Entry[];
  controller: AbortController;
  result: Promise<Result>;
};

export function resourceGraph<T>(
  root: string,
  handler: ResourceHandler<T>,
  dependencies: Readonly<Record<string, ResourceHandler>>,
  engine: Interpreter,
  timeout: number,
  onLoading: () => void,
  onResult: (result: Result) => void
) {
  const handlers = new Map(Object.entries(dependencies));
  handlers.set(root, handler);
  const cache = new Map<string, Entry>();
  let order: Resource[] = [];
  let current: Entry | undefined;

  function clear() {
    current = undefined;
    order = [];
    for (const entry of cache.values()) entry.controller.abort();
    cache.clear();
  }

  // Validate the entire reachable graph before granting access to any handler.
  function update(nodes: readonly AnswerUiNode[]) {
    const declarations = new Map<string, Resource | null>();
    for (const node of nodes) {
      if (node.type === 'resource')
        declarations.set(node.name, declarations.has(node.name) ? null : node);
    }
    const sorted: Resource[] = [];
    const path = new Set<string>();
    const done = new Set<string>();
    function visit(name: string): boolean {
      if (done.has(name)) return true;
      const resource = declarations.get(name);
      const binding = handlers.get(name);
      if (!resource || !binding || path.has(name)) return false;
      path.add(name);
      for (const parent of resource.dependsOn ?? []) {
        if (!binding.allowedInputs?.includes(parent) || !visit(parent))
          return false;
      }
      path.delete(name);
      done.add(name);
      sorted.push(resource);
      return true;
    }
    if (!visit(root)) {
      clear();
      onResult({ ok: false, failedResource: root });
      return;
    }
    order = sorted;
    for (const [name, entry] of cache)
      if (!done.has(name)) {
        entry.controller.abort();
        cache.delete(name);
      }
    reconcile();
  }

  async function request(
    resource: Resource,
    parents: Entry[],
    signal: AbortSignal,
    delay: number
  ): Promise<Result> {
    const { name, args, refreshMs, dependsOn = [] } = resource;
    try {
      const inputs = new Map<string, unknown>();
      if (parents.length) {
        const values = await Promise.all(
          parents.map((parent) => parent.result)
        );
        for (const [i, result] of values.entries()) {
          if (!result.ok) return result;
          inputs.set(dependsOn[i], result.value);
        }
      }
      signal.throwIfAborted();
      if (delay) await engine.sleep(delay, signal);
      signal.throwIfAborted();
      const binding = handlers.get(name);
      if (!binding) throw Error('Unbound resource');
      const value = await engine.run(
        (s) => binding.load(args, s, inputs),
        signal,
        timeout
      );
      signal.throwIfAborted();
      void engine.sleep(refreshMs, signal).then(
        () => {
          if (!signal.aborted) reconcile(name);
        },
        () => undefined
      );
      return { ok: true, value };
    } catch {
      return { ok: false, failedResource: name };
    }
  }

  // Replacing a parent changes its identity. Only its descendants become stale.
  function reconcile(force?: string | readonly string[]) {
    for (const resource of order) {
      const { name, dependsOn = [] } = resource;
      const parents = dependsOn.map((parent) => cache.get(parent) as Entry);
      const key = JSON.stringify([
        resource.args,
        resource.debounceMs,
        resource.refreshMs,
        dependsOn,
      ]);
      const old = cache.get(name);
      if (
        !(typeof force === 'string' ? force === name : force?.includes(name)) &&
        old?.key === key &&
        parents.every((p, i) => old.parents[i] === p)
      )
        continue;
      old?.controller.abort();
      const controller = new AbortController();
      cache.set(name, {
        key,
        parents,
        controller,
        result: request(
          resource,
          parents,
          controller.signal,
          force ? 0 : resource.debounceMs
        ),
      });
    }
    const next = cache.get(root);
    if (!next || next === current) return;
    current = next;
    onLoading();
    void next.result.then((result) => {
      if (current === next) onResult(result);
    });
  }
  return {
    update,
    clear,
    refresh: (name: string | readonly string[] = root) => reconcile(name),
  };
}
