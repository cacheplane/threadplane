import type { ThreadState } from '@langchain/langgraph-sdk';
import { describe, expect, it } from 'vitest';
import { projectBranchTree, projectCheckpoints } from './checkpoint-tree';
import {
  branchOf,
  projectMessageVersions,
  resolveBranch,
  versionPath,
} from './message-versions';
import { position, saved } from './testing/checkpoint-fixture';

const human = (id: string) => ({ id, type: 'human', content: id });
const ai = (id: string) => ({ id, type: 'ai', content: id });
const turn1 = [human('u1'), ai('a1')];
const child = (id: string, parent: string | null, messages: unknown[]) =>
  saved(id, messages, {
    parent_checkpoint: parent === null ? null : position(parent),
  });
/** A tree from a history page, newest first as the backend sends it. */
const tree = (history: ThreadState[]) =>
  projectBranchTree(projectCheckpoints(undefined, history));

const base = [
  child('t1-done', 't1-input', turn1),
  child('t1-input', 'start', [human('u1')]),
  child('start', null, []),
];
/** Three versions of the second turn, forked at `t1-done`; `c-c` is newest. */
const threeWay = [
  child('c-c', 't1-done', [...turn1, human('u3'), ai('a3')]),
  child('c-b', 't1-done', [...turn1, human('u2b'), ai('a2b')]),
  child('c-a', 't1-done', [...turn1, human('u2a'), ai('a2a')]),
  ...base,
];
/** `threeWay` with two versions of a third turn below `c-c`; `d-b` is newest. */
const nested = [
  child('d-b', 'c-c', [...turn1, human('u3'), ai('a3'), human('u4b')]),
  child('d-a', 'c-c', [...turn1, human('u3'), ai('a3'), human('u4a')]),
  ...threeWay,
];

describe('projectMessageVersions', () => {
  it('finds no versions in a linear history', () => {
    expect(projectMessageVersions(tree(base), '')).toEqual({});
  });

  it('keys a fork of user turns by the selected user message, newest by default', () => {
    expect(projectMessageVersions(tree(threeWay), '')).toEqual({
      u3: { index: 2, count: 3 },
    });
  });

  it('follows the branch to an older version', () => {
    expect(projectMessageVersions(tree(threeWay), 'c-a')).toEqual({
      u2a: { index: 0, count: 3 },
    });
  });

  it('lists each turn with versions on the path', () => {
    expect(projectMessageVersions(tree(nested), 'c-c>d-a')).toEqual({
      u3: { index: 2, count: 3 },
      u4a: { index: 0, count: 2 },
    });
    // The second turn's fork is not on an older version's path.
    expect(projectMessageVersions(tree(nested), 'c-b')).toEqual({
      u2b: { index: 1, count: 3 },
    });
  });

  it('gives no entry to a fork whose alternatives do not start with a user message', () => {
    const tools = [
      child('r-b', 't1-input', [human('u1'), ai('a1b')]),
      child('r-a', 't1-input', [human('u1'), ai('a1a')]),
      child('t1-input', 'start', [human('u1')]),
      child('start', null, []),
    ];
    expect(projectMessageVersions(tree(tools), '')).toEqual({});
  });

  it('counts the versions of a turn whose backend saved each input before applying it', () => {
    // Each edit forks from the input checkpoint of the version on screen, so
    // later versions sit one fork deeper, behind a checkpoint that adds nothing.
    const inputs = [
      child('e3', 'x2', [...turn1, human('u2c')]),
      child('x2', 'x1', turn1),
      child('e2', 'x1', [...turn1, human('u2b')]),
      child('x1', 'x0', turn1),
      child('e1', 'x0', [...turn1, human('u2a')]),
      child('x0', 't1-done', turn1),
      ...base,
    ];
    expect(projectMessageVersions(tree(inputs), '')).toEqual({
      u2c: { index: 2, count: 3 },
    });
    expect(projectMessageVersions(tree(inputs), 'x1>e2')).toEqual({
      u2b: { index: 1, count: 3 },
    });
    expect(versionPath(tree(inputs), '', 'u2c', 0)).toBe('e1');
    expect(versionPath(tree(inputs), 'e1', 'u2a', 1)).toBe('x1>e2');
  });
});

describe('versionPath', () => {
  it('names the alternative of the chosen version', () => {
    expect(versionPath(tree(threeWay), '', 'u3', 1)).toBe('c-b');
    expect(versionPath(tree(threeWay), '', 'u3', 0)).toBe('c-a');
  });

  it('drops the choices below the turn and the newest at the end', () => {
    expect(versionPath(tree(nested), 'c-c>d-a', 'u3', 0)).toBe('c-a');
    expect(versionPath(tree(nested), 'c-c>d-a', 'u4a', 1)).toBe('');
    expect(versionPath(tree(nested), '', 'u4b', 0)).toBe('c-c>d-a');
    expect(versionPath(tree(threeWay), 'c-a', 'u2a', 2)).toBe('');
  });

  it('is undefined for a message with no versions or an index out of range', () => {
    expect(versionPath(tree(threeWay), '', 'u1', 0)).toBeUndefined();
    expect(versionPath(tree(threeWay), '', 'u2a', 0)).toBeUndefined();
    expect(versionPath(tree(threeWay), '', 'u3', 3)).toBeUndefined();
    expect(versionPath(tree(threeWay), '', 'u3', -1)).toBeUndefined();
    expect(versionPath(tree(threeWay), '', 'u3', 0.5)).toBeUndefined();
  });
});

describe('branchOf and resolveBranch', () => {
  it('names the branch that ends at a checkpoint', () => {
    expect(branchOf(tree(nested), 'd-a')).toBe('c-c>d-a');
    expect(branchOf(tree(nested), 'c-a')).toBe('c-a');
    expect(branchOf(tree(nested), 'd-b')).toBe('');
    expect(branchOf(tree(nested), 'missing')).toBeUndefined();
  });

  it('resolves a branch only when every choice names an alternative', () => {
    expect(resolveBranch(tree(nested), 'c-c>d-a')).toMatchObject({
      leaf: { id: 'd-a' },
      branch: 'c-c>d-a',
    });
    expect(resolveBranch(tree(nested), 'c-b')).toMatchObject({
      leaf: { id: 'c-b' },
      branch: 'c-b',
    });
    expect(resolveBranch(tree(nested), 'c-c>d-b')).toMatchObject({
      leaf: { id: 'd-b' },
      branch: '',
    });
    expect(resolveBranch(tree(nested), 'missing')).toBeUndefined();
    expect(resolveBranch(tree(nested), 'c-a>d-a')).toBeUndefined();
  });
});
