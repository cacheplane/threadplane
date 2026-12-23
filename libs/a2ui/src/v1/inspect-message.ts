import { createA2uiRuntime, type RuntimeOptions } from './index.js';
import {
  A2uiRejection,
  createA2uiStream,
  FrameError,
  record,
  type Finding,
} from './protocol.js';

/** A problem found in a finished message, with its severity and, where known, its line and surface. */
export interface MessageFinding extends Finding {
  /** 'error': the message, or a whole surface in it, is not drawn. 'warning': it is drawn with something missing. */
  readonly severity: 'error' | 'warning';
  /** The runtime's code for a rejection, or an end-state code. */
  readonly code: string;
  /** 1-based index of the non-empty line the finding is about. Absent for end-state findings. */
  readonly line?: number;
  readonly surfaceId?: string;
}

// The chat starts an A2UI message with this line.
const marker = '---a2ui_JSON---';

/** The finding for the frame that stopped the message. The frame is absent when its line was never read as JSON. */
function rejection(
  error: unknown,
  frame: unknown,
  line: number
): MessageFinding {
  const at = { severity: 'error', line } as const;
  // Every valid frame holds its version and one operation object.
  const [operation, body] =
    (record(frame) &&
      Object.entries(frame).find(([, value]) => record(value))) ||
    [];
  const target =
    record(body) && typeof body['surfaceId'] === 'string'
      ? body['surfaceId']
      : undefined;
  if (error instanceof A2uiRejection) {
    const surfaceId = error.surfaceId ?? target;
    const index = error.path?.match(/^\/components\/(\d+)(?:\/|$)/)?.[1];
    const components = record(body) ? body['components'] : undefined;
    const component =
      index !== undefined && Array.isArray(components)
        ? components[Number(index)]
        : undefined;
    const componentId = record(component) ? component['id'] : undefined;
    return {
      ...at,
      code: error.code,
      path:
        error.path &&
        (operation === 'createSurface' || operation === 'updateComponents')
          ? '/' + operation + error.path
          : '/',
      fix: error.message.slice(error.code.length + 2),
      ...(surfaceId ? { surfaceId } : {}),
      ...(typeof componentId === 'string' ? { componentId } : {}),
    };
  }
  const invalid = { ...at, code: 'INVALID_FRAME' };
  if (error instanceof FrameError) return { ...invalid, ...error.finding };
  if (error instanceof SyntaxError && frame === undefined)
    return { ...invalid, path: '/', fix: 'The line is not valid JSON.' };
  return {
    ...invalid,
    path: '/',
    fix: error instanceof Error ? error.message : String(error),
    ...(target ? { surfaceId: target } : {}),
  };
}

/**
 * Applies a finished message, as JSONL text or a list of frames, to a private read-only runtime and reports what it refuses.
 * Inspection stops at the first refused frame. It sends nothing and runs no function call. Host options that cannot create a runtime throw.
 */
export function inspectA2uiMessage(
  source: string | readonly unknown[],
  options?: RuntimeOptions
): MessageFinding[] {
  const runtime = createA2uiRuntime({
    ...options,
    readOnly: true,
    send: undefined,
  });
  const warnings: MessageFinding[] = [];
  let applied = 0;
  // The frame being applied, kept when it throws.
  let current: unknown;
  const target = {
    apply(frame: unknown) {
      current = frame;
      runtime.apply(frame);
      current = undefined;
      applied++;
      if (
        record(frame) &&
        ('callRendererFunction' in frame || 'agentFunctionResponse' in frame)
      )
        warnings.push({
          severity: 'warning',
          code: 'FUNCTION_CALL_NOT_CHECKED',
          line: applied,
          path: '/',
          fix: `Line ${applied} is a function call or response. Inspection does not run it, so its outcome is not checked.`,
        });
    },
  };
  try {
    if (typeof source === 'string') {
      // The stream gives the chat's line splitting, line limit and JSON errors.
      const stream = createA2uiStream(target);
      const [first] = source.split('\n', 1);
      stream.push(
        first.trim() === marker ? source.slice(first.length + 1) : source
      );
      stream.end();
    } else for (const frame of source) target.apply(frame);
    return warnings;
  } catch (error) {
    return [rejection(error, current, applied + 1)];
  } finally {
    runtime.dispose();
  }
}
