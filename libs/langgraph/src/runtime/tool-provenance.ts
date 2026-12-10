import type { ToolExecutionResult } from '@threadplane/core/tools';
import { ownValue } from './ownership.js';

// The invocation string and stored result encoding come from core, so a
// ToolExecutionStore written by a LangGraph session reads the same in an AG-UI
// one. Only `ownResult` stays here: it freezes into this runtime's ownership.
export {
  ɵcanonicalToolInvocation as canonicalInvocation,
  ɵcaptureToolAcquisition as captureAcquisition,
  ɵcaptureToolSettlement as captureSettlement,
  ɵdecodeToolResult as decodeResult,
  ɵencodeToolResult as encodeResult,
} from '@threadplane/core/tools';

/**
 * True for the result that carries a value: the one whose `ok` is truthy.
 * A type predicate, because an application may compile this source without
 * strict null checks, where a truthy `ok` does not narrow the result.
 */
export function succeeded(
  result: ToolExecutionResult
): result is Extract<ToolExecutionResult, { readonly ok: true }> {
  return Boolean(result.ok);
}

export function ownResult(result: ToolExecutionResult): ToolExecutionResult {
  return Object.freeze(
    succeeded(result)
      ? { ok: true, value: ownValue(result.value) }
      : { ok: false, error: result.error }
  );
}
