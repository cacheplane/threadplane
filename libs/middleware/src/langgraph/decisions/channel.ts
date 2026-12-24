import { Annotation } from '@langchain/langgraph';
import type { DecisionRecord } from './types.js';

const DEFAULT_KEEP = 50;

function isRecord(entry: unknown): entry is DecisionRecord {
  return (
    !!entry &&
    typeof entry === 'object' &&
    !Array.isArray(entry) &&
    typeof (entry as { id?: unknown }).id === 'string'
  );
}

/**
 * Reducer for the `decisions` channel. Records append; a record whose id
 * already exists replaces it in place; only the newest `keep` survive. A single
 * record is a one-element list, and `null` or `undefined` changes nothing.
 * Entries that are not objects with a string `id`, in the update or in the
 * current list, are skipped rather than thrown on.
 */
export function reduceDecisions(
  current: readonly DecisionRecord[] | null | undefined,
  update: readonly DecisionRecord[] | DecisionRecord | null | undefined,
  keep: number = DEFAULT_KEEP
): DecisionRecord[] {
  const merged: DecisionRecord[] = Array.isArray(current) ? current.filter(isRecord) : [];
  const incoming: readonly unknown[] =
    update === undefined || update === null ? [] : Array.isArray(update) ? update : [update];
  for (const record of incoming) {
    if (!isRecord(record)) continue;
    const at = merged.findIndex((existing) => existing.id === record.id);
    if (at >= 0) merged[at] = record;
    else merged.push(record);
  }
  if (keep <= 0) return [];
  return merged.length > keep ? merged.slice(merged.length - keep) : merged;
}

/**
 * State channel for model decisions. Spread into Annotation.Root:
 *
 * ```ts
 * const State = Annotation.Root({ ...MessagesAnnotation.spec, ...decisionsChannel() });
 * ```
 */
export function decisionsChannel(options?: { readonly keep?: number }) {
  const keep = options?.keep ?? DEFAULT_KEEP;
  return {
    decisions: Annotation<DecisionRecord[], DecisionRecord[] | DecisionRecord | null | undefined>({
      reducer: (current, update) => reduceDecisions(current, update, keep),
      default: () => [],
    }),
  };
}
