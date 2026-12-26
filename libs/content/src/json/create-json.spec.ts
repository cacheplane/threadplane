import { create, push, finish } from '@cacheplane/json-stream';
import { describe, expect, it, vi } from 'vitest';
import { createJsonOwner } from './create-json.js';
import { createProjection } from './projection.js';
import type { JsonDocument } from './types.js';

const doc = (
  content: string,
  phase: JsonDocument['phase'] = 'streaming',
  generation = 'a'
): JsonDocument => ({ generation, phase, content });
function instrument() {
  const counts = { create: 0, push: 0, finish: 0, project: 0 };
  const suffixes: string[] = [];
  const fail = { create: false, push: false, finish: false, project: false };
  const work = {
    create() {
      counts.create++;
      if (fail.create) throw new Error('create failure');
      return create();
    },
    push(state: Parameters<typeof push>[0], text: string) {
      counts.push++;
      suffixes.push(text);
      const next = push(state, text);
      if (fail.push) throw new Error('push failure');
      return next;
    },
    finish(state: Parameters<typeof finish>[0]) {
      counts.finish++;
      const next = finish(state);
      if (fail.finish) throw new Error('finish failure');
      return next;
    },
    createProjection() {
      const project = createProjection();
      return (state: Parameters<typeof project>[0]) => {
        counts.project++;
        const owned = project(state);
        if (fail.project) throw new Error('project failure');
        return owned;
      };
    },
  };
  return { counts, suffixes, fail, work };
}

describe('JSON owner parser lifecycle', () => {
  it('feeds only suffixes, keeps reads/no-ops inert and finishes once', () => {
    const probe = instrument();
    const owner = createJsonOwner(doc('"a'), {}, probe.work);
    const snapshot = owner.getSnapshot();
    const notify = vi.fn();
    owner.subscribe(notify)();
    owner.update(doc('"a'));
    expect(owner.getSnapshot()).toBe(snapshot);
    expect(probe.counts).toEqual({ create: 1, push: 1, finish: 0, project: 1 });
    owner.update(doc('"ab'));
    owner.update(doc('"abc"', 'complete'));
    owner.update(doc('"abc"', 'complete'));
    expect(probe.suffixes).toEqual(['"a', 'b', 'c"']);
    expect(probe.counts.finish).toBe(1);
    owner.update(doc('[1', 'streaming', 'b'));
    expect(probe.counts.create).toBe(2);
    owner.dispose();
    owner.dispose();
    expect(probe.counts.finish).toBe(1);
    expect(notify).not.toHaveBeenCalled();
  });
  it('finishes empty suffixes exactly once and rejects violations before work', () => {
    const probe = instrument();
    const owner = createJsonOwner(doc(''), {}, probe.work);
    owner.update(doc('', 'complete'));
    const snapshot = owner.getSnapshot();
    expect(snapshot.error?.code).toBe('UNEXPECTED_END');
    owner.update(doc('', 'complete'));
    const counts = { ...probe.counts };
    expect(() => owner.update(doc('null', 'complete'))).toThrow(/contract/);
    expect(() => owner.update(doc(''))).toThrow(/contract/);
    expect(probe.counts).toEqual(counts);
    expect(probe.counts.finish).toBe(1);
    expect(owner.getSnapshot()).toBe(snapshot);
  });
  it('captures policy once and replaces invalid documents only on explicit rebuild', () => {
    const probe = instrument();
    let reads = 0;
    const owner = createJsonOwner(
      doc('{"a":1'),
      {
        get violationPolicy(): 'rebuild' {
          reads++;
          return 'rebuild';
        },
      },
      probe.work
    );
    owner.update(doc('true', 'complete'));
    owner.update(doc('null'));
    expect(reads).toBe(1);
    expect(probe.counts.create).toBe(3);
    expect(owner.getSnapshot().root?.value).toBeNull();
  });
  it.each(['push', 'finish', 'project'] as const)(
    'rolls back %s exceptions and replays accepted input on recovery',
    (failure) => {
      const probe = instrument();
      const owner = createJsonOwner(doc('"a'), {}, probe.work);
      const before = owner.getSnapshot(),
        notify = vi.fn();
      owner.subscribe(notify);
      probe.fail[failure] = true;
      expect(() => owner.update(doc('"ab"', 'complete'))).toThrow(/failure/);
      expect(owner.getSnapshot()).toBe(before);
      expect(before.root?.value).toBe('a');
      expect(notify).not.toHaveBeenCalled();
      const counts = { ...probe.counts };
      owner.update(doc('"a'));
      expect(probe.counts).toEqual(counts);
      probe.fail[failure] = false;
      probe.fail.create = true;
      expect(() => owner.update(doc('"abc"', 'complete'))).toThrow(
        /create failure/
      );
      expect(owner.getSnapshot()).toBe(before);
      probe.fail.create = false;
      owner.update(doc('"abc"', 'complete'));
      expect(owner.getSnapshot().root?.value).toBe('abc');
      expect(owner.getSnapshot().complete).toBe(true);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(probe.suffixes.slice(-2)).toEqual(['"a', 'bc"']);
    }
  );
});

describe('JSON nesting limit', () => {
  const deep = (levels: number) =>
    `{"title":"Ops",\n"x":${'['.repeat(levels)}${']'.repeat(levels)},"y":1}`;
  /** Levels of the projected tree, walked without recursion. */
  const levels = (owner: ReturnType<typeof createJsonOwner>) => {
    let depth = 0;
    for (
      let node = owner.getSnapshot().root;
      node && (node.kind === 'array' || node.kind === 'object');
      node = Object.values(node.children).at(-1) ?? null
    )
      depth++;
    return depth;
  };

  it('reads 128 levels', () => {
    const owner = createJsonOwner(doc(deep(127), 'complete'), {}, instrument().work);
    expect(owner.getSnapshot().error).toBeNull();
    expect(owner.getSnapshot().complete).toBe(true);
    expect(owner.getSnapshot().root?.value).toEqual(JSON.parse(deep(127)));
  });

  it.each([128, 3000, 100000])(
    'ends %i levels as a syntax error at the bracket over the limit',
    (count) => {
      const probe = instrument();
      const text = deep(count);
      const owner = createJsonOwner(doc(text, 'complete'), {}, probe.work);
      const { error, complete, root } = owner.getSnapshot();
      const index = text.indexOf('[') + 127;
      expect(error).toEqual({
        code: 'INVALID_SYNTAX',
        message: 'JSON nesting limit exceeded',
        index,
        line: 2,
        column: index - text.indexOf('\n'),
      });
      expect(Object.isFrozen(error)).toBe(true);
      expect(complete).toBe(false);
      expect(root).toMatchObject({ kind: 'object', status: 'incomplete' });
      expect(root?.value).toMatchObject({ title: 'Ops' });
      expect(levels(owner)).toBe(128);
      // The parser never sees what lies past the limit: only a character that
      // is invalid there, which places the error.
      expect(probe.suffixes).toEqual([text.slice(0, index), '\0']);
    }
  );

  it('gives the same tree and error streamed one character at a time', () => {
    const text = deep(3000);
    const whole = createJsonOwner(doc(text), {}, instrument().work).getSnapshot();
    const owner = createJsonOwner(doc(''), {}, instrument().work);
    for (let end = 1; end <= 400; end++) owner.update(doc(text.slice(0, end)));
    const stopped = owner.getSnapshot();
    owner.update(doc(text, 'complete'));
    expect(owner.getSnapshot().error).toBe(stopped.error);
    expect(owner.getSnapshot().error).toEqual(whole.error);
    expect(owner.getSnapshot().root).toEqual(whole.root);
    expect(owner.getSnapshot().document.content).toBe(text);
  });

  it('reports an earlier syntax error instead', () => {
    const owner = createJsonOwner(
      doc(`{} ${deep(3000)}`, 'complete'),
      {},
      instrument().work
    );
    expect(owner.getSnapshot().error?.code).toBe('TRAILING_CONTENT');
  });

  it('starts counting again for a new generation and after a rebuild', () => {
    const owner = createJsonOwner(
      doc(deep(3000)),
      { violationPolicy: 'rebuild' },
      instrument().work
    );
    owner.update(doc('{"b":[2]}', 'complete', 'b'));
    expect(owner.getSnapshot().root?.value).toEqual({ b: [2] });
    expect(owner.getSnapshot().complete).toBe(true);
    owner.update(doc('{"c":', 'streaming', 'b'));
    owner.update(doc('{"c":[3]}', 'complete', 'b'));
    expect(owner.getSnapshot().root?.value).toEqual({ c: [3] });
  });
});
