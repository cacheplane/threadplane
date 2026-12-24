import type { A2uiNode } from './contracts.js';
import {
  createA2uiRuntime,
  type A2uiRuntime,
  type RuntimeOptions,
} from './index.js';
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
  /** A sentence describing what is wrong. */
  fix: string;
  /**
   * For a string source, the 1-based non-empty line, counted after the chat marker when there is one.
   * For an array source, the 1-based index of the frame. Absent for end-state findings.
   */
  readonly line?: number;
  /** The surface the finding is about, when known. */
  readonly surfaceId?: string;
}

// The chats treat content that starts with this, after any whitespace, as A2UI.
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
  const invalid = {
    ...at,
    code: 'INVALID_FRAME',
    ...(target ? { surfaceId: target } : {}),
  };
  if (error instanceof FrameError) {
    const { path, fix, componentId } = error.finding;
    return {
      ...invalid,
      path,
      fix,
      ...(componentId === undefined ? {} : { componentId }),
    };
  }
  if (error instanceof SyntaxError && frame === undefined)
    return { ...invalid, path: '/', fix: 'The line is not valid JSON.' };
  return {
    ...invalid,
    path: '/',
    fix: error instanceof Error ? error.message : String(error),
  };
}

/** The latest definition of each component id, per live surface, in creation and definition order. */
type Definitions = Map<string, Map<string, Record<string, unknown>>>;

/** Keeps the definitions in step with a frame the runtime has applied. */
function track(surfaces: Definitions, frame: unknown) {
  if (!record(frame)) return;
  const {
    createSurface: created,
    updateComponents: updated,
    deleteSurface: deleted,
  } = frame;
  if (record(deleted)) surfaces.delete(deleted['surfaceId'] as string);
  if (record(created)) surfaces.set(created['surfaceId'] as string, new Map());
  const body = created ?? updated;
  if (!record(body) || !Array.isArray(body['components'])) return;
  const definitions = surfaces.get(body['surfaceId'] as string);
  for (const component of body['components'])
    definitions?.set(component.id, component);
}

/** The ids of the defined components that no chain of mentions connects to "root". */
function unattached(
  definitions: ReadonlyMap<string, Record<string, unknown>>
): string[] {
  const attached = new Set(['root']);
  function mention(value: unknown) {
    if (typeof value === 'string') {
      if (definitions.has(value)) attached.add(value);
    } else if (value && typeof value === 'object')
      Object.values(value).forEach(mention);
  }
  // A set visits the ids added to it while it is being iterated.
  for (const id of attached) {
    const properties = { ...definitions.get(id) };
    delete properties['id'];
    delete properties['component'];
    mention(properties);
  }
  return [...definitions.keys()].filter((id) => !attached.has(id));
}

/** What one live surface leaves undrawn although no frame was refused. */
function surfaceFindings(
  surfaceId: string,
  root: A2uiNode | undefined,
  definitions: ReadonlyMap<string, Record<string, unknown>>
): MessageFinding[] {
  const findings: MessageFinding[] = [];
  const reported = new Set<string>();
  function report(
    severity: MessageFinding['severity'],
    code: string,
    fix: string,
    componentId?: string,
    // Tells apart findings that share a component, such as its undefined children.
    detail?: string
  ) {
    const key = JSON.stringify([code, componentId, detail]);
    if (reported.has(key)) return;
    reported.add(key);
    findings.push({
      severity,
      code,
      path: '/',
      fix,
      surfaceId,
      ...(componentId === undefined ? {} : { componentId }),
    });
  }
  if (!root) {
    // A root of an unknown type is only a placeholder, so the view omits it although it is defined.
    const defined = definitions.get('root');
    if (defined)
      report(
        'error',
        'UNKNOWN_COMPONENT_TYPE',
        `"root" has the type "${defined['component']}", which no registered catalog defines, so nothing is drawn.`,
        'root'
      );
    else
      report(
        'error',
        'NO_ROOT',
        `Surface "${surfaceId}" has no component with the id "root", so nothing is drawn.`
      );
    return findings;
  }
  function walk(node: A2uiNode, parentId: string) {
    const { id, type, state } = node;
    if (state === 'pending')
      report(
        'warning',
        'UNDEFINED_CHILD',
        `"${parentId}" refers to "${id}", which no message defines.`,
        parentId,
        id
      );
    else if (state === 'unknown-type')
      report(
        'warning',
        'UNKNOWN_COMPONENT_TYPE',
        `"${id}" has the type "${type}", which no registered catalog defines. A placeholder is drawn.`,
        id
      );
    else if (state === 'cyclic')
      report(
        'warning',
        'CYCLIC_REFERENCE',
        `"${id}" contains itself. A placeholder is drawn.`,
        id
      );
    for (const child of node.children) walk(child, id);
  }
  walk(root, root.id);
  for (const id of unattached(definitions))
    report(
      'warning',
      'UNATTACHED_COMPONENT',
      `"${id}" is not attached to "root", so it is never drawn.`,
      id
    );
  return findings;
}

/** What a message whose every frame was applied still leaves undrawn. */
function endState(
  runtime: A2uiRuntime,
  surfaces: Definitions
): MessageFinding[] {
  if (!surfaces.size)
    return [
      {
        severity: 'error',
        code: 'NO_SURFACE',
        path: '/',
        fix: 'The message leaves no surface, so nothing is drawn.',
      },
    ];
  return [...surfaces].flatMap(([id, definitions]) =>
    surfaceFindings(id, runtime.surface(id)?.root, definitions)
  );
}

/**
 * Applies a finished message, as JSONL text or an array of frame objects, to a private read-only runtime and reports what it refuses.
 * An array of JSONL strings or of content blocks is not an array of frames. When `message.content` holds content blocks, pass its text.
 * The `---a2ui_JSON---` marker is skipped when present, but its absence is not reported: text without it is still read as JSONL.
 * A chat only treats content that starts with the marker as A2UI. It shows other content as text, or reads it as a render spec
 * when it starts with `{`, so a test on a whole reply should assert the marker as well.
 * Inspection stops at the first refused frame, and that rejection is then the only finding.
 * When every frame is applied, it also reports what the live surfaces leave undrawn: no surface, no root or a root of an unknown type,
 * undefined, unknown or cyclic children, and components that are never attached to the root.
 * Nothing is sent to the agent and no action is executed. Function call and response frames are reported as ignored, because a chat message never runs them.
 * Bindings are still resolved, which evaluates the host's catalog functions as rendering does. Host options that cannot create a runtime throw,
 * and so does a source that is neither a string nor an array.
 */
export function inspectA2uiMessage(
  source: string | readonly unknown[],
  options?: RuntimeOptions
): MessageFinding[] {
  if (typeof source !== 'string' && !Array.isArray(source))
    throw new TypeError(
      'inspectA2uiMessage expects a string or an array of frames.'
    );
  const runtime = createA2uiRuntime({
    ...options,
    readOnly: true,
    send: undefined,
  });
  const warnings: MessageFinding[] = [];
  const surfaces: Definitions = new Map();
  let applied = 0;
  // The frame being applied, kept when it throws.
  let current: unknown;
  const target = {
    apply(frame: unknown) {
      current = frame;
      runtime.apply(frame);
      current = undefined;
      applied++;
      track(surfaces, frame);
      if (
        record(frame) &&
        ('callRendererFunction' in frame || 'agentFunctionResponse' in frame)
      )
        warnings.push({
          severity: 'warning',
          code: 'FUNCTION_CALL_IGNORED',
          line: applied,
          path: '/',
          fix: `Line ${applied} is a function call or response. A chat message never runs these, so the frame is ignored.`,
        });
    },
  };
  try {
    try {
      if (typeof source === 'string') {
        // The stream gives the chat's line splitting, line limit and JSON errors.
        const stream = createA2uiStream(target);
        const start = source.search(/\S/);
        stream.push(
          start >= 0 && source.startsWith(marker, start)
            ? source.slice(start + marker.length)
            : source
        );
        stream.end();
      } else for (const frame of source) target.apply(frame);
    } catch (error) {
      return [rejection(error, current, applied + 1)];
    }
    // Outside the catch: a fault in this pass is not a refused frame.
    return [...warnings, ...endState(runtime, surfaces)];
  } finally {
    runtime.dispose();
  }
}
