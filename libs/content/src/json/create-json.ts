import {
  create,
  push,
  finish,
  type StreamError,
  type StreamState,
} from '@cacheplane/json-stream';
import { createOwner } from '../document/create-owner.js';
import { createJsonDepthGuard } from './depth.js';
import { createProjection } from './projection.js';
import type { Json, JsonDocument, JsonOptions, JsonSnapshot } from './types.js';

/**
 * Create an application-owned incremental JSON document. A document may nest
 * 128 levels; a bracket that opens another is a syntax error at that bracket.
 */
export function createJson(
  initial: JsonDocument,
  options: JsonOptions = {}
): Json {
  return createJsonOwner(initial, options, {
    create,
    push,
    finish,
    createProjection,
  });
}

/** @internal Narrow work/failure seam, not exported from the feature entry. */
export function createJsonOwner(
  initial: JsonDocument,
  options: JsonOptions,
  work: {
    create: typeof create;
    push: typeof push;
    finish: typeof finish;
    createProjection: typeof createProjection;
  }
): Json {
  type Derived = {
    state: StreamState;
    readonly guard: (text: string) => number;
    readonly project: ReturnType<typeof createProjection>;
  };
  function prepare(document: JsonDocument) {
    const next: Derived = {
      state: work.create(),
      guard: createJsonDepthGuard(),
      project: work.createProjection(),
    };
    feed(next, document.content, document.phase === 'complete');
    return next;
  }
  /** Reads new text, as far as the nesting of the whole document allows. */
  function feed(owner: Derived, added: string, last: boolean) {
    const safe = owner.guard(added);
    if (added) owner.state = work.push(owner.state, added.slice(0, safe));
    // An earlier error, a syntax error included, stays the reported one.
    if (safe < added.length && !owner.state.error) {
      // No JSON holds this character here, so the parser places a syntax error
      // where the bracket that opens one level too many was.
      const ended = work.push(owner.state, '\0');
      const message = 'JSON nesting limit exceeded';
      const error = { ...(ended.error as StreamError), message };
      owner.state = { ...ended, error };
    }
    if (last) owner.state = work.finish(owner.state);
  }
  return createOwner('JSON', initial, options.violationPolicy, {
    prepare,
    append: feed,
    read: (document, { state, project }): JsonSnapshot => ({
      document,
      ...project(state),
    }),
  });
}
