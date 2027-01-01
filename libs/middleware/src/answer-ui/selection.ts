import { catalog } from './catalog.generated.js';

export type AnswerUiCapability = typeof catalog.groups[number]['id'];
export type AnswerUiContext = {
  readonly threadId: string;
  readonly branchId: string;
  readonly turnId: string;
  readonly invocationId: string;
  readonly previousMessage?: string;
  /** Server deadline in milliseconds since the Unix epoch. */
  readonly expiresAt?: number;
};

export interface AnswerUiOptions {
  readonly allowedCapabilities?: readonly AnswerUiCapability[];
  readonly defaultCapabilities?: readonly AnswerUiCapability[];
  /** Include independent enum observations from an existing planning step. */
  readonly intent?: boolean;
  /** Require all optional provider extension fields, permitting null. */
  readonly strict?: boolean;
}

export interface AnswerUiPreparation {
  /** Private output of this execution's planner. Never read from client state. */
  readonly selection?: unknown;
  /** Only trusted server decisions, never tool arguments or returned text. */
  readonly toolSelections?: readonly unknown[];
  readonly context?: AnswerUiContext;
}

export type AnswerUiRejection =
  | 'invalid-intent' | 'stale-follow-up' | 'malformed' | 'stale'
  | 'conflict' | 'duplicate' | 'denied' | 'unknown';

type Vocabulary = typeof catalog.vocabulary;
export type AnswerUiIntent = {
  readonly [K in keyof Vocabulary]?: K extends 'interaction' | 'followUp'
    ? Vocabulary[K][number] : readonly Vocabulary[K][number][]
};

const ids = catalog.groups.map(g => g.id);
const keys = ['threadId', 'branchId', 'turnId', 'invocationId'] as const;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function configuration(options: AnswerUiOptions) {
  const { allowedCapabilities = ids, defaultCapabilities = [], intent = false, strict = false } = options;
  for (const [list, permitted] of [[allowedCapabilities, ids], [defaultCapabilities, allowedCapabilities]] as const) {
    if (!Array.isArray(list) || list.some(id => !permitted.includes(id)) || new Set(list).size !== list.length)
      throw new TypeError('Invalid Answer UI capabilities or defaults outside allowlist');
  }
  if (typeof intent !== 'boolean' || typeof strict !== 'boolean')
    throw new TypeError('Expected boolean Answer UI options');
  return {
    allowed: ids.filter(id => allowedCapabilities.includes(id)),
    defaults: ids.filter(id => defaultCapabilities.includes(id)),
    intent, strict,
  };
}

type Config = ReturnType<typeof configuration>;
type Reject = (code: AnswerUiRejection) => void;
export function current(context: unknown): context is AnswerUiContext {
  return record(context) && keys.every(key => {
    const id = context[key];
    return typeof id === 'string' && id.trim() && id.length <= 256;
  }) && (context.expiresAt === undefined ||
    (Number.isSafeInteger(context.expiresAt) && Number(context.expiresAt) > Date.now()));
}

function observations(value: unknown, matched: boolean, reject: Reject): AnswerUiIntent | undefined {
  if (value == null) return;
  if (!record(value)) {
    reject('invalid-intent');
    return;
  }
  const intent: Record<string, unknown> = {};
  for (const [name, choices] of Object.entries(catalog.vocabulary)) {
    const raw = value[name];
    if (raw == null) continue;
    const single = name === 'interaction' || name === 'followUp';
    const list = single ? [raw] : raw;
    if (!Array.isArray(list) || list.length > 3 || (name === 'goals' && !list.length) ||
        new Set(list).size !== list.length || list.some(item => !(choices as readonly string[]).includes(item))) {
      reject('invalid-intent');
    } else if (name === 'followUp' && !matched) {
      reject('stale-follow-up');
    } else {
      intent[name] = single ? raw : Object.freeze([...list]);
    }
  }
  return Object.keys(intent).length ? Object.freeze(intent) : undefined;
}

function proposal(raw: unknown, cfg: Config, context: AnswerUiContext | undefined, reject: Reject) {
  if (!record(raw) || Object.keys(raw).some(k => !['binding', 'capabilities', 'intent'].includes(k))) {
    reject('malformed');
    return;
  }
  const { binding, capabilities } = raw;
  if (binding !== undefined && (!current(context) || !current(binding) ||
      keys.some(key => context[key] !== binding[key]))) {
    reject('stale');
    return;
  }
  if (capabilities != null && (!Array.isArray(capabilities) || capabilities.length > 64 ||
      capabilities.some(id => typeof id !== 'string'))) {
    reject('malformed');
    return;
  }
  const selected = new Set<AnswerUiCapability>();
  for (const id of capabilities ?? []) {
    if (!ids.includes(id)) reject('unknown');
    else if (!cfg.allowed.includes(id)) reject('denied');
    else if (selected.has(id)) reject('duplicate');
    else selected.add(id);
  }
  const matched = !!context?.previousMessage && record(binding) && binding.previousMessage === context.previousMessage;
  return {
    ids: capabilities == null ? undefined : ids.filter(id => selected.has(id)),
    intent: cfg.intent ? observations(raw.intent, matched, reject) : undefined,
  };
}

export function select(cfg: Config, { selection, context, toolSelections = [] }: AnswerUiPreparation) {
  const rejections = new Set<AnswerUiRejection>();
  let decision: ReturnType<typeof proposal>;
  if (context !== undefined && !current(context)) rejections.add('stale');
  else if (selection != null) decision = proposal(selection, cfg, context, r => rejections.add(r));
  else if (!Array.isArray(toolSelections) || toolSelections.length > 64) rejections.add('malformed');
  else if (toolSelections.length) {
    const tools = toolSelections.map(item => proposal(item, cfg, context, r => rejections.add(r)));
    if (tools.every(tool => JSON.stringify(tool) === JSON.stringify(tools[0]))) decision = tools[0];
    else rejections.add('conflict');
  }
  const source = decision?.ids ? (selection != null ? 'plan' : 'tool') : cfg.defaults.length ? 'default' : 'core';
  return {
    capabilities: Object.freeze(decision?.ids ?? cfg.defaults),
    intent: decision?.intent,
    source, rejections: Object.freeze([...rejections]),
  } as const;
}
