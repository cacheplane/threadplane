import type { StateDeltaEvent, StateSnapshotEvent } from '@ag-ui/client';
import type { PlainValue } from '@threadplane/core';
import { ɵwithoutAnswerUiFields } from '@threadplane/core/tools';
import { copyData } from './copy-data.js';
import { applyPatch, type JsonPatchOp } from './apply-patch.js';

/**
 * The document of a session created without a state. It is still sent with
 * each request, but until the application or the backend replaces it the
 * session holds no state to report.
 */
export const NO_STATE: PlainValue = Object.freeze({});

/** Own the document without admitting receiver fields as application state. */
export function ownState(value: unknown): PlainValue {
  return copyData(ɵwithoutAnswerUiFields(value), true) as PlainValue;
}

/** Each request owns a fresh mutable graph; JSON transport is a separate policy. */
export function requestState(value: PlainValue): unknown {
  return copyData(value, false);
}

/** Previous is already owned. Changed results are captured in full, in O(N). */
export function applyState(
  previous: PlainValue,
  event: StateSnapshotEvent | StateDeltaEvent
): PlainValue {
  if (event.type === 'STATE_SNAPSHOT') return ownState(event.snapshot);
  const operations = copyData(event.delta, false);
  const next = applyPatch(previous, operations as readonly JsonPatchOp[]);
  return Object.is(next, previous) ? previous : ownState(next);
}
