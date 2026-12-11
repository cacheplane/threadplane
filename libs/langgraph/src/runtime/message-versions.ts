import type { AgentMessageVersions } from '@threadplane/core';
import type {
  LangGraphBranchFork,
  LangGraphBranchTree,
  LangGraphCheckpoint,
} from './checkpoint-tree.js';
import { record, roleOf } from './wire-message.js';

/*
 * A branch is the fork choices joined with `>`, one for each fork passed, as
 * `selectBranch` reads it: each choice is the id of the first checkpoint of
 * an alternative. At a fork the branch does not name, the newest alternative
 * is followed.
 */

/** One version of a turn: the fork choices that lead to it, and the user
 * message that starts it. */
interface Version {
  readonly choices: readonly string[];
  readonly messageId: string;
}
/** A fork passed on the selected path, with the alternative chosen there and
 * the number of messages the checkpoint before it holds. */
interface Step {
  readonly fork: LangGraphBranchFork;
  readonly choice: string | undefined;
  readonly base: number | undefined;
}
/** A turn with versions on the selected path: its first fork's step, the
 * versions in order, oldest first, and the one selected. */
interface Turn {
  readonly start: number;
  readonly versions: readonly Version[];
  readonly index: number;
}

function firstId(sequence: LangGraphBranchTree): string | undefined {
  const node = sequence.items[0];
  return node?.type === 'node' ? node.value.id : undefined;
}

function messagesOf(checkpoint: LangGraphCheckpoint): readonly unknown[] {
  const messages = checkpoint.values['messages'];
  return Array.isArray(messages) ? messages : [];
}

/** The fork's alternative a branch choice names, or the newest. */
function choose(
  fork: LangGraphBranchFork,
  choice: string | undefined
): LangGraphBranchTree | undefined {
  return (
    fork.items.find((candidate) => firstId(candidate) === choice) ??
    fork.items[fork.items.length - 1]
  );
}

/** The forks on a branch's path, in order. */
function walk(tree: LangGraphBranchTree, branch: string): Step[] {
  const chosen = branch ? branch.split('>') : [];
  const steps: Step[] = [];
  let base: number | undefined;
  let sequence: LangGraphBranchTree | undefined = tree;
  while (sequence) {
    let next: LangGraphBranchTree | undefined;
    for (const item of sequence.items) {
      if (item.type === 'node') {
        base = messagesOf(item.value).length;
        continue;
      }
      next = choose(item, chosen[steps.length]);
      steps.push({ fork: item, choice: next && firstId(next), base });
      break;
    }
    sequence = next;
  }
  return steps;
}

/**
 * What an alternative adds after `base` messages: the user message it starts
 * with, a fork it reaches before adding any message, nothing at all, or a
 * first message that is not a user message.
 */
function firstAddition(
  sequence: LangGraphBranchTree,
  base: number
):
  | { readonly messageId: string }
  | { readonly fork: LangGraphBranchFork }
  | 'none'
  | 'other' {
  for (const item of sequence.items) {
    if (item.type === 'fork') return { fork: item };
    const messages = messagesOf(item.value);
    if (messages.length <= base) continue;
    const message = record(messages[base]);
    const id = message?.['id'];
    return message && roleOf(message) === 'user' && typeof id === 'string' && id
      ? { messageId: id }
      : 'other';
  }
  return 'none';
}

/**
 * The versions a fork offers when each of its alternatives begins by adding a
 * root user message after `base` messages; undefined when one adds anything
 * else first. An alternative that reaches another fork before adding a
 * message offers that fork's versions in its place: a backend that saves a
 * run's input before applying it forks again there. One that adds nothing is
 * left out.
 */
function versionsAt(
  fork: LangGraphBranchFork,
  base: number
): Version[] | undefined {
  const versions: Version[] = [];
  for (const alternative of fork.items) {
    const id = firstId(alternative);
    if (id === undefined) continue;
    const added = firstAddition(alternative, base);
    if (added === 'none') continue;
    if (added === 'other') return undefined;
    if ('messageId' in added) {
      versions.push({ choices: [id], messageId: added.messageId });
      continue;
    }
    const nested = versionsAt(added.fork, base);
    if (!nested) return undefined;
    for (const version of nested)
      versions.push({
        choices: [id, ...version.choices],
        messageId: version.messageId,
      });
  }
  return versions;
}

/** The turns with versions on a branch's path, with the steps they came from. */
function turnsOf(tree: LangGraphBranchTree, branch: string) {
  const steps = walk(tree, branch);
  const turns: Turn[] = [];
  for (let start = 0; start < steps.length; ) {
    const { fork, base } = steps[start];
    const versions = base === undefined ? undefined : versionsAt(fork, base);
    const index =
      versions && versions.length >= 2
        ? versions.findIndex((version) =>
            version.choices.every(
              (choice, offset) => steps[start + offset]?.choice === choice
            )
          )
        : -1;
    if (versions && index >= 0) {
      turns.push({ start, versions, index });
      start += versions[index].choices.length;
    } else start += 1;
  }
  return { steps, turns };
}

/**
 * For each turn with more than one version on the branch's path, keyed by the
 * id of the user message that starts it there: which version the branch
 * shows, and how many the tree holds. A turn is a fork whose alternatives
 * each begin by adding a root user message.
 */
export function projectMessageVersions(
  tree: LangGraphBranchTree,
  branch: string
): Readonly<Record<string, AgentMessageVersions>> {
  const result: Record<string, AgentMessageVersions> = {};
  for (const { versions, index } of turnsOf(tree, branch).turns) {
    const key = versions[index].messageId;
    if (Object.hasOwn(result, key)) continue;
    result[key] = Object.freeze({ index, count: versions.length });
  }
  return Object.freeze(result);
}

/**
 * The branch that shows version `index` of the turn starting at `messageId`
 * on `branch`'s path: the same choices before that turn, that version's
 * choice, and the newest alternative below it. Undefined when the turn has no
 * versions there or `index` is not one of them. Choices of the newest
 * alternative at the end of the branch are left out, so the newest version
 * of a default path is `''`.
 */
export function versionPath(
  tree: LangGraphBranchTree,
  branch: string,
  messageId: string,
  index: number
): string | undefined {
  const { steps, turns } = turnsOf(tree, branch);
  const turn = turns.find(
    (candidate) => candidate.versions[candidate.index].messageId === messageId
  );
  if (!turn || !Number.isInteger(index) || index < 0) return undefined;
  const version = turn.versions[index];
  if (!version) return undefined;
  return branchToken(tree, [
    ...steps.slice(0, turn.start).map((step) => step.choice),
    ...version.choices,
  ]);
}

/** The branch for a list of fork choices, without the trailing choices of
 * the newest alternative, which a branch follows anyway. */
function branchToken(
  tree: LangGraphBranchTree,
  choices: readonly (string | undefined)[]
): string {
  const resolved: { id: string | undefined; newest: boolean }[] = [];
  let sequence: LangGraphBranchTree | undefined = tree;
  while (sequence && resolved.length < choices.length) {
    let next: LangGraphBranchTree | undefined;
    for (const item of sequence.items) {
      if (item.type === 'node') continue;
      next = choose(item, choices[resolved.length]);
      resolved.push({
        id: next && firstId(next),
        newest: next === item.items[item.items.length - 1],
      });
      break;
    }
    sequence = next;
  }
  while (resolved.length && resolved[resolved.length - 1].newest)
    resolved.pop();
  return resolved.map(({ id }) => id ?? '').join('>');
}

/**
 * The branch to publish as `snapshot.branch` for `branch`, where the empty
 * branch follows the newest version of every turn. Undefined when it is the
 * branch of the head (`headId`), which a session without a branch shows. The
 * newest versions, when the head is on another, are named in full: an empty
 * name would restore the head instead.
 */
export function publishedBranch(
  tree: LangGraphBranchTree,
  branch: string,
  headId: string | undefined
): string | undefined {
  const head = headId === undefined ? '' : branchOf(tree, headId) ?? '';
  if (branch === head) return undefined;
  if (branch) return branch;
  const ids: string[] = [];
  let sequence: LangGraphBranchTree | undefined = tree;
  while (sequence) {
    let next: LangGraphBranchTree | undefined;
    for (const item of sequence.items) {
      if (item.type === 'node') continue;
      next = item.items[item.items.length - 1];
      ids.push(next ? firstId(next) ?? '' : '');
      break;
    }
    sequence = next;
  }
  return ids.length ? ids.join('>') : undefined;
}

/** The branch whose path ends at the checkpoint `checkpointId`; undefined
 * when the tree does not hold it. */
export function branchOf(
  tree: LangGraphBranchTree,
  checkpointId: string
): string | undefined {
  const pending: LangGraphBranchTree[] = [tree];
  while (pending.length) {
    const sequence = pending.pop() as LangGraphBranchTree;
    for (const item of sequence.items) {
      if (item.type === 'fork') pending.push(...item.items);
      else if (item.value.id === checkpointId)
        return branchToken(tree, item.path);
    }
  }
  return undefined;
}

/**
 * The last checkpoint of a branch whose every choice names an alternative of
 * a fork on its path, with the branch as `branchOf` would name it; undefined
 * when a choice names none or the path has fewer forks than choices.
 */
export function resolveBranch(
  tree: LangGraphBranchTree,
  branch: string
): { readonly leaf: LangGraphCheckpoint; readonly branch: string } | undefined {
  const chosen = branch ? branch.split('>') : [];
  let leaf: LangGraphCheckpoint | undefined;
  let depth = 0;
  let sequence: LangGraphBranchTree | undefined = tree;
  while (sequence) {
    let next: LangGraphBranchTree | undefined;
    for (const item of sequence.items) {
      if (item.type === 'node') {
        leaf = item.value;
        continue;
      }
      next =
        depth < chosen.length
          ? item.items.find((candidate) => firstId(candidate) === chosen[depth])
          : item.items[item.items.length - 1];
      if (!next) return undefined;
      depth += 1;
      break;
    }
    sequence = next;
  }
  if (!leaf || depth < chosen.length) return undefined;
  return { leaf, branch: branchToken(tree, chosen) };
}
