import type {
  AstNode,
  StreamState,
  StreamError,
} from '@cacheplane/json-stream';
import type { JsonNode, JsonError, JsonPartialValue } from './types.js';

type Of<K> = Extract<JsonNode, { readonly kind: K }>;

function array<T>(values: T[], prior?: readonly T[]): readonly T[] {
  return prior &&
    prior.length === values.length &&
    values.every((value, index) => Object.is(value, prior[index]))
    ? prior
    : Object.freeze(values);
}
function record<T>(
  entries: readonly (readonly [string, T])[],
  prior?: Readonly<Record<string, T>>
): Readonly<Record<string, T>> {
  // fromEntries defines own data properties, including __proto__ and the empty key.
  const value: Record<string, T> = Object.fromEntries(entries);
  const keys = Object.keys(value),
    old = prior && Object.keys(prior);
  return prior &&
    old?.length === keys.length &&
    keys.every(
      (key, index) => old[index] === key && Object.is(prior[key], value[key])
    )
    ? prior
    : Object.freeze(value);
}

/** @internal Own the current canonical graph; no vendor values enter snapshots. */
export function createProjection() {
  const nodes = new Map<number, JsonNode>();
  const errors = new WeakMap<StreamError, JsonError>();
  return (state: StreamState) => {
    function project(node: AstNode): JsonNode {
      const cached = nodes.get(node.id);
      // A finished node never changes again, and neither does anything in it.
      if (cached?.status === 'complete') return cached;
      const prior = cached?.kind === node.kind ? cached : undefined;
      const base = { id: node.id, kind: node.kind, status: node.status };
      let next: JsonNode;
      switch (node.kind) {
        case 'array': {
          const old = prior as Of<'array'> | undefined;
          // Even unchanged canonical parents may have newly completed children.
          const children = array(
            node.children.map((id) => project(state.nodes[id])),
            old?.children
          );
          const value = array(
            children.map((child) => child.value),
            old?.value
          );
          next = { ...base, children, value } as JsonNode;
          break;
        }
        case 'object': {
          const old = prior as Of<'object'> | undefined;
          const children = record(
            node.children.map(
              (id, index) =>
                [node.keys[index], project(state.nodes[id])] as const
            ),
            old?.children
          );
          const value = record<JsonPartialValue>(
            Object.entries(children).map(
              ([key, child]) => [key, child.value] as const
            ),
            old?.value
          );
          next = { ...base, children, value } as JsonNode;
          break;
        }
        case 'string':
        case 'number':
          next = {
            ...base,
            buffer: node.buffer,
            value: node.value,
          } as JsonNode;
          break;
        default:
          next = { ...base, value: node.value } as JsonNode;
      }
      const owned =
        prior &&
        (Object.keys(next) as (keyof JsonNode)[]).every((key) =>
          Object.is(next[key], prior[key])
        )
          ? prior
          : Object.freeze(next);
      nodes.set(node.id, owned);
      return owned;
    }
    let error: JsonError | null = null;
    if (state.error) {
      error = errors.get(state.error) ?? Object.freeze({ ...state.error });
      errors.set(state.error, error);
    }
    return {
      root: state.rootId === null ? null : project(state.nodes[state.rootId]),
      error,
      complete: state.complete && error === null,
    };
  };
}
