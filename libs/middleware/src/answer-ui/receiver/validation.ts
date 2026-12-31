import { createHash } from 'node:crypto';
import {
  MAX_BYTES,
  text,
  validBinding,
  type ReceiverControl,
  type ReceiverMessage,
  type ReceiverSource,
  type VerifiedPrefix,
} from './types.js';

type RecordValue = Record<string, unknown>;

export function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const only = (value: RecordValue, keys: string[]) =>
  Object.keys(value).every((k) => keys.includes(k));
const index = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Exact UTF-8 final Markdown. No normalization or fence rewriting. */
export function revision(markdown: string): string {
  return createHash('sha256').update(markdown).digest('hex');
}

interface Eligible {
  source: ReceiverSource;
  age: number;
}

function eligible(prefix: VerifiedPrefix): Map<string, Eligible> | undefined {
  const { binding, messages, ancestry, sources } = prefix;
  const ancestors = new Set(ancestry);
  if (
    !validBinding(binding) ||
    ancestry.at(-1) !== binding.branch ||
    ancestors.size !== ancestry.length
  ) {
    return undefined;
  }
  const history = new Map<
    string,
    { message: ReceiverMessage; prompt?: string; at: number }
  >();
  let users = 0;
  let prompt: string | undefined;
  for (const message of messages) {
    if (
      !text(message.id, 256) ||
      history.has(message.id) ||
      message.id === binding.turn ||
      typeof message.content !== 'string'
    )
      return undefined;
    if (message.role === 'user') {
      users++;
      prompt = message.id;
    } else if (message.role !== 'assistant') return undefined;
    history.set(message.id, { message, prompt, at: users });
  }
  const found = new Map<string, Eligible>();
  for (const source of sources) {
    const origin = source.binding;
    const stored = history.get(source.message);
    if (
      !stored ||
      !validBinding(origin) ||
      origin.principal !== binding.principal ||
      origin.deployment !== binding.deployment ||
      origin.worker !== binding.worker ||
      origin.thread !== binding.thread ||
      !ancestors.has(origin.branch)
    )
      continue;
    if (
      found.has(source.message) ||
      stored.prompt !== origin.turn ||
      stored.message.role !== 'assistant' ||
      !stored.message.content ||
      revision(stored.message.content) !== source.revision
    )
      return undefined;
    found.set(source.message, { source, age: users - stored.at });
  }
  return found;
}

function matches(control: ReceiverControl, value: unknown) {
  if (control.kind === 'number') return Number.isFinite(value);
  if (control.kind === 'toggle') return typeof value === 'boolean';
  return (
    control.kind === 'choice' && text(value) && control.options?.includes(value)
  );
}

function validBlock(block: RecordValue, { source, age }: Eligible) {
  const { controls } = block;
  if (
    !only(block, ['message', 'revision', 'block', 'controls']) ||
    block.revision !== source.revision ||
    !index(block.block) ||
    !Array.isArray(controls) ||
    !controls.length ||
    controls.length > 24
  )
    return false;
  const authored = source.blocks[block.block] ?? [];
  const remaining = new Map(authored.map((item) => [item.label, item]));
  if (remaining.size !== authored.length) return false;
  for (const item of controls) {
    if (
      !record(item) ||
      !only(item, ['label', 'value', 'saidSince']) ||
      !text(item.label)
    )
      return false;
    const since = Object.hasOwn(item, 'saidSince') ? item.saidSince : 0;
    const control = remaining.get(item.label);
    if (
      !control ||
      !index(since) ||
      since > age ||
      !matches(control, item.value)
    )
      return false;
    remaining.delete(item.label);
  }
  return true;
}

function validRendered(
  rendered: unknown,
  previous: ReceiverMessage | undefined,
  sources: Map<string, Eligible>
) {
  if (
    !record(rendered) ||
    !previous ||
    !only(rendered, ['message', 'revision', 'changed', 'controls']) ||
    rendered.message !== previous.id ||
    typeof rendered.changed !== 'boolean'
  )
    return false;
  const source = sources.get(previous.id)?.source;
  if (!source || rendered.revision !== source.revision) return false;
  const kinds = rendered.controls;
  const authored = new Set(
    Object.values(source.blocks)
      .flat()
      .map((control) => control.kind)
  );
  return (
    Array.isArray(kinds) &&
    kinds.length > 0 &&
    kinds.length <= 6 &&
    kinds.length === new Set(kinds).size &&
    kinds.every(
      (kind) =>
        authored.has(kind) &&
        ['number', 'toggle', 'choice', 'action', 'drag', 'scrub'].includes(kind)
    )
  );
}

/** Validate again at the actual worker parent. Never accept a partial snapshot. */
export function validatedJson(
  data: unknown,
  prefix: VerifiedPrefix
): string | undefined {
  try {
    if (
      !record(data) ||
      !only(data, ['version', 'settings', 'rendered']) ||
      data.version !== 1 ||
      !Array.isArray(data.settings) ||
      data.settings.length > 8 ||
      (!data.settings.length && !Object.hasOwn(data, 'rendered'))
    )
      return undefined;
    const sources = eligible(prefix);
    if (
      !sources ||
      (Object.hasOwn(data, 'rendered') &&
        !validRendered(data.rendered, prefix.messages.at(-1), sources))
    ) {
      return undefined;
    }
    const seen = new Set<string>();
    for (const block of data.settings) {
      if (!record(block) || !text(block.message, 256)) return undefined;
      const source = sources.get(block.message);
      if (!source || !validBlock(block, source)) return undefined;
      const key = JSON.stringify([block.message, block.block]);
      if (seen.has(key)) return undefined;
      seen.add(key);
    }
    const payload = JSON.stringify(data);
    return Buffer.byteLength(payload) <= MAX_BYTES ? payload : undefined;
  } catch {
    return undefined;
  }
}
