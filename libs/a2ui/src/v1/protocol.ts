import {
  AgentToRendererMessageSchema,
  RendererToAgentMessageSchema,
  ComponentCommonSchema,
} from './engine.generated.js';

/** The canonical Basic catalog identifier advertised by the 1.0 renderer. */
export const basicCatalogId =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
/** Maps wire versions to the catalog identifiers supported by a renderer. */
export type Capabilities = Readonly<
  Record<'1.0', { readonly supportedCatalogIds: readonly string[] }>
>;
/** Returns 1.0 only for peers advertising the corresponding Basic catalog. */
export function negotiateA2ui(
  peer: Readonly<Record<string, { supportedCatalogIds?: readonly string[] }>>
) {
  const ids = peer['1.0']?.supportedCatalogIds;
  return Array.isArray(ids) && ids.includes(basicCatalogId) ? '1.0' : undefined;
}
/** A JSON value accepted by the wire protocol. Numbers must be finite and arrays must have no gaps. */
export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };
/** A JSON object representing the root of a surface model or a named set of arguments. */
export type Model = Record<string, Json>;
type Target = { surfaceId: string };
type Component = { id: string; component: string } & Model;
type Response = { functionCallId: string } & (
  | { value: Json }
  | { error: { code: string; message: string } }
);
/** Names a function in a specific catalog and supplies its optional arguments. */
export type FunctionCall = { '@call': string; catalogId: string; args?: Model };
type Call = { functionCallId: string; callFunction: FunctionCall };
/** A single 1.0 agent frame that creates, updates or deletes a surface, invokes a renderer function or answers a call. */
export type Inbound = { version: '1.0' } & (
  | {
      createSurface: Target & {
        catalogId?: string;
        components?: Component[];
        dataModel?: Model;
        metadata?: Model;
        sendDataModel?: boolean;
      };
    }
  | { updateComponents: Target & { components: Component[] } }
  | { updateDataModel: Target & { path?: string; value: Json } }
  | { deleteSurface: Target }
  | { callRendererFunction: Call & Partial<Target> }
  | { agentFunctionResponse: Response }
);
/** A single 1.0 renderer frame carrying an action, a function call or response, or an error. */
export type Outbound = { version: '1.0' } & (
  | {
      action: Target & {
        name: string;
        sourceComponentId: string;
        context: Model;
        timestamp: string;
        catalogId?: string;
        userMessage?: string;
        metadata?: Model;
      };
    }
  | { callAgentFunction: Target & Call }
  | { rendererFunctionResponse: Response }
  | {
      error: {
        code: string;
        message: string;
        surfaceId?: string;
        functionCallId?: string;
        path?: string;
      };
    }
);

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Do not stringify before checking. JSON.stringify would silently drop an
// undefined update or turn a non-finite number into a deletion.
export function copyJson(value: unknown): Json {
  // The shortest JSON array entries use two characters apiece. Preserve
  // the default 1 MiB JSONL envelope even for arrays of single digits.
  return copy(value, 0, { remaining: 524288 });
}

// The SDK can grow arrays past their end. Expose the gaps as JSON nulls
// only when reading model values. Never normalize malformed wire input.
export function copyModelValue(value: unknown): Json {
  return copy(value, 0);
}

// A model can accumulate multiple bounded frames. Its nesting includes both
// the destination pointer and the new subtree, and index 10000 is legal.
function copy(
  value: unknown,
  depth: number,
  budget?: { remaining: number }
): Json {
  const model = budget === undefined;
  if (budget && --budget.remaining < 0)
    throw Error('A2UI value limit exceeded');
  if (depth > (model ? 256 : 128)) throw Error('A2UI nesting limit exceeded');
  if (value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return value;
  if (!model && Array.isArray(value) && value.length > 10000)
    throw Error('A2UI collection limit exceeded');
  if (Array.isArray(value))
    return Array.from(value, (v) =>
      model && v === undefined ? null : copy(v, depth + 1, budget)
    );
  if (
    record(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  ) {
    if (!model && Object.keys(value).length > 10000)
      throw Error('A2UI collection limit exceeded');
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, copy(v, depth + 1, budget)])
    );
  }
  throw Error('Expected A2UI JSON');
}

export class FrameError extends Error {
  constructor(readonly finding: Finding) {
    super(finding.fix + ' at ' + finding.path);
  }
}

/** A frame the runtime refused. The message stays `code: message`. */
export class A2uiRejection extends Error {
  readonly code: string;
  readonly path?: string;
  readonly surfaceId?: string;
  constructor(error: {
    code: string;
    message: string;
    path?: string;
    surfaceId?: string;
  }) {
    super(error.code + ': ' + error.message);
    this.code = error.code;
    this.path = error.path;
    this.surfaceId = error.surfaceId;
  }
}

function checkDepth(path: string) {
  if (path.split('/', 130).length > 129)
    throw Error('A2UI path limit exceeded');
}

// The SDK's schema can strip extra directive keys. Never let a
// mixed object be interpreted differently by validation and execution.
// Apply only to expressions, never to application data or metadata.
function checkDirectives(
  value: unknown,
  path: string,
  componentId?: string
): void {
  if (Array.isArray(value))
    return value.forEach((v, i) =>
      checkDirectives(v, path + '/' + i, componentId)
    );
  if (!record(value)) return;
  if (
    Object.hasOwn(value, '@path') &&
    (typeof value['@path'] !== 'string' || Object.keys(value).length !== 1)
  )
    throw new FrameError({
      path,
      componentId,
      fix: 'Use @path alone with a string pointer.',
    });
  if (typeof value['@path'] === 'string') checkDepth(value['@path']);
  if (
    Object.hasOwn(value, '@call') &&
    (typeof value['@call'] !== 'string' ||
      Object.keys(value).some(
        (key) => !['@call', 'args', 'catalogId'].includes(key)
      ))
  )
    throw new FrameError({
      path,
      componentId,
      fix: 'Use @call with only args and catalogId.',
    });
  for (const [key, child] of Object.entries(value))
    if (key !== '@metadata')
      checkDirectives(
        child,
        path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1'),
        componentId
      );
}

/** Copies and checks one 1.0 frame. The runtime checks catalog rules and surface state when applying the frame. */
export function decodeA2ui(
  input: unknown,
  options?: { strictMode?: boolean }
): Inbound {
  const value = copyJson(input);
  if (
    options?.strictMode === false &&
    record(value) &&
    record(value['createSurface'])
  )
    delete value['createSurface']['theme'];
  const parsed = AgentToRendererMessageSchema.safeParse(value);
  if (!parsed.success)
    throw new FrameError({
      path: '/' + parsed.error.issues[0].path.join('/'),
      fix: 'Invalid A2UI 1.0 frame. Check the operation and required fields.',
    });
  const frame = value as Inbound;
  const body = Object.values(frame).find(record);
  if (record(body) && body['surfaceId'] === '')
    throw Error('Empty A2UI surface ID');
  if (
    'updateDataModel' in frame &&
    !Object.hasOwn(frame.updateDataModel, 'value')
  )
    throw new FrameError({
      path: '/updateDataModel/value',
      fix: 'Missing value. Supply null for deletion.',
    });
  if ('updateDataModel' in frame) {
    const { value, path } = frame.updateDataModel;
    if (path) checkDepth(path);
    if ((!path || path === '/') && value !== null && !record(value))
      throw Error('Expected a root object');
  }
  if ('agentFunctionResponse' in frame) {
    const result = frame.agentFunctionResponse;
    if (Object.hasOwn(result, 'value') === Object.hasOwn(result, 'error'))
      throw Error('Expected exactly one function result');
  }
  const components =
    'createSurface' in frame
      ? frame.createSurface.components
      : 'updateComponents' in frame
      ? frame.updateComponents.components
      : undefined;
  if ('callRendererFunction' in frame)
    checkDirectives(
      frame.callRendererFunction.callFunction,
      '/callRendererFunction/callFunction'
    );
  const operation =
    'createSurface' in frame ? 'createSurface' : 'updateComponents';
  for (const [i, component] of (components ?? []).entries()) {
    const path = '/' + operation + '/components/' + i;
    const componentId =
      typeof component.id === 'string' ? component.id : undefined;
    checkDirectives(component, path, componentId);
    if (!ComponentCommonSchema.safeParse(component).success)
      throw new FrameError({
        path,
        componentId,
        fix: 'Invalid component envelope',
      });
  }
  return frame;
}

export function outbound(value: unknown): Outbound {
  const result = RendererToAgentMessageSchema.parse(value);
  return JSON.parse(JSON.stringify(result)) as Outbound;
}

/** Buffers newline-delimited JSON for one target. Call end to flush the last line. A parse or application error closes the stream. */
export function createA2uiStream(
  target: { apply(frame: unknown): void },
  limit = 1048576
) {
  let buffer = '',
    closed = false;
  function push(chunk: string) {
    if (closed) throw Error('A2UI stream closed');
    try {
      let start = 0;
      while (start < chunk.length) {
        const end = chunk.indexOf('\n', start);
        const stop = end < 0 ? chunk.length : end;
        if (buffer.length + stop - start > limit)
          throw Error('A2UI line limit exceeded');
        buffer += chunk.slice(start, stop);
        if (end < 0) break;
        const line = buffer;
        buffer = '';
        start = end + 1;
        if (line.trim()) target.apply(JSON.parse(line));
      }
    } catch (error) {
      closed = true;
      buffer = '';
      throw error;
    }
  }
  return {
    push,
    end() {
      push('\n');
      closed = true;
    },
  };
}

/** A migration or validation hint with a location in the input and an optional component identifier. */
export interface Finding {
  path: string;
  fix: string;
  componentId?: string;
}
/** Identifies common migration hazards or a 1.0 frame error without mutating the source or applying it to a session. */
export function inspectA2ui(frame: unknown): Finding[] {
  if (!record(frame)) return [{ path: '/', fix: 'Use a single JSON object.' }];
  if (frame['version'] === '1.0') {
    try {
      decodeA2ui(frame);
      return [];
    } catch (error) {
      if (error instanceof FrameError) return [error.finding];
      return [
        { path: '/', fix: 'Check the operation, required fields and version.' },
      ];
    }
  }
  const findings: Finding[] = [];
  const update = frame['updateDataModel'];
  if (record(update) && update['value'] == null)
    findings.push({
      path: '/updateDataModel/value',
      fix:
        update['value'] === null
          ? 'Review literal null. It deletes a named key in 1.0.'
          : 'Supply null for deletion.',
    });
  const batch = frame['updateComponents'];
  if (record(batch) && Array.isArray(batch['components']))
    batch['components'].forEach((item, i) => {
      if (!record(item)) return;
      const componentId = String(item['id']);
      const warn = (key: string, fix: string) =>
        findings.push({
          path: '/updateComponents/components/' + i + '/' + key,
          componentId,
          fix,
        });
      if (componentId.includes('-'))
        warn(
          'id',
          'Rename consistently, check collisions and update child references.'
        );
      if (/^h[1-5]$/.test(String(item['variant'])))
        warn('variant', 'Review heading Markdown.');
      if ('validationRegexp' in item)
        warn('validationRegexp', 'Replace with a regex check.');
      if ('action' in item)
        warn(
          'action',
          'Review function permissions and migrate dynamic context.'
        );
    });
  findings.push({
    path: '/version',
    fix: 'Use 1.0 with the matching catalog and migrate bindings and checks.',
  });
  return findings;
}
