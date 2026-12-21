/** One message of the conversation, in the plain form sent to the decision model. */
export interface ConversationMessage {
  readonly role: 'user' | 'assistant' | 'tool';
  readonly content: string;
  readonly toolCalls?: readonly {
    readonly name: string;
    readonly args: unknown;
  }[];
}

const DEFAULT_LAST = 8;
const DEFAULT_MAX_CHARS = 16000;

// A Map, not a plain object: a kind such as `constructor`, `toString` or
// `__proto__` (LangChain's serialized form has `type: 'constructor'`) must not
// resolve to an inherited member.
const ROLES: ReadonlyMap<string, ConversationMessage['role']> = new Map([
  ['human', 'user'],
  ['user', 'user'],
  ['ai', 'assistant'],
  ['assistant', 'assistant'],
  ['tool', 'tool'],
]);

function kindOf(message: Record<string, unknown>): string | undefined {
  for (const method of ['getType', '_getType'] as const) {
    const fn = message[method];
    if (typeof fn === 'function') {
      const kind = (fn as () => unknown).call(message);
      if (typeof kind === 'string') return kind;
    }
  }
  if (typeof message['type'] === 'string') return message['type'];
  if (typeof message['role'] === 'string') return message['role'];
  return undefined;
}

function flatten(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block: unknown) => {
      if (typeof block === 'string') return block;
      if (!block || typeof block !== 'object') return '[unknown]';
      const { type, text } = block as { type?: unknown; text?: unknown };
      if (type === 'text') return typeof text === 'string' ? text : '';
      return typeof type === 'string' ? `[${type.replace(/_url$/, '')}]` : '[unknown]';
    })
    .join(' ');
}

function toMessage(raw: unknown): ConversationMessage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const message = raw as Record<string, unknown>;
  const kind = kindOf(message);
  const role = kind === undefined ? undefined : ROLES.get(kind);
  if (role === undefined) return undefined;
  const content = flatten(message['content']);
  const calls = message['tool_calls'] ?? message['toolCalls'];
  const toolCalls = Array.isArray(calls)
    ? calls.map((call: { name?: unknown; args?: unknown }) => ({
        name: String(call?.name ?? ''),
        args: call?.args,
      }))
    : [];
  return toolCalls.length > 0 ? { role, content, toolCalls } : { role, content };
}

const CIRCULAR = '[Circular]';
const UNSERIALIZABLE = '[Unserializable]';

/**
 * `JSON.stringify(value)`, for the values it throws on: a BigInt is spelled as
 * its decimal string, a reference back to an enclosing object as `"[Circular]"`,
 * and a value whose `toJSON` or getter throws as `"[Unserializable]"`. Every
 * other value is spelled exactly as `JSON.stringify` spells it.
 *
 * This is where the JavaScript and Python measurements can differ. Python has
 * no BigInt (its int is measured as bare digits, so a BigInt here measures two
 * units longer), and Python's fallback for a value JSON cannot spell is
 * `str(value)`, which has no JavaScript twin. Both spell a cycle `"[Circular]"`.
 */
function safeJson(value: unknown, ancestors: object[]): string | undefined {
  let current = value;
  if (current !== null && typeof current === 'object') {
    const toJSON = (current as { toJSON?: unknown }).toJSON;
    if (typeof toJSON === 'function') {
      try {
        current = toJSON.call(current);
      } catch {
        return JSON.stringify(UNSERIALIZABLE);
      }
    }
  }
  if (typeof current === 'bigint') return JSON.stringify(current.toString());
  if (current === null || typeof current !== 'object') return JSON.stringify(current);
  if (ancestors.includes(current)) return JSON.stringify(CIRCULAR);
  ancestors.push(current);
  try {
    if (Array.isArray(current)) {
      const items = current.map((item) => safeJson(item, ancestors) ?? 'null');
      return `[${items.join(',')}]`;
    }
    const entries: string[] = [];
    for (const key of Object.keys(current)) {
      let entry: unknown;
      try {
        entry = (current as Record<string, unknown>)[key];
      } catch {
        entry = UNSERIALIZABLE;
      }
      const spelled = safeJson(entry, ancestors);
      if (spelled !== undefined) entries.push(`${JSON.stringify(key)}:${spelled}`);
    }
    return `{${entries.join(',')}}`;
  } finally {
    ancestors.pop();
  }
}

/** Compact JSON length in UTF-16 code units. Never throws. */
function jsonLength(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return (safeJson(value, []) ?? '').length;
  }
}

const fits = (messages: readonly ConversationMessage[], maxChars: number) =>
  jsonLength(messages) <= maxChars;

/**
 * A message whose content is longer than `maxChars + 1` code units can never
 * fit whole, and a cut of it is at most that long, so its content is shortened
 * to `maxChars + 1` before any measuring. The output is unchanged; the cost of
 * measuring a very large tool result no longer grows with its size.
 */
function trimmed(message: ConversationMessage, maxChars: number): ConversationMessage {
  const limit = Math.max(0, maxChars + 1);
  return message.content.length > limit
    ? { ...message, content: message.content.slice(0, limit) }
    : message;
}

/** `content` cut to `length` code units, backing off a split surrogate pair, plus `…`. */
function cut(content: string, length: number): string {
  let end = length;
  const code = content.charCodeAt(end - 1);
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${content.slice(0, end)}…`;
}

/** The message reduced until `[message]` fits, or undefined when it cannot. */
function fitOne(
  message: ConversationMessage,
  maxChars: number
): ConversationMessage | undefined {
  if (fits([message], maxChars)) return message;
  const attempt = (n: number) => ({ ...message, content: cut(message.content, n) });
  if (!fits([attempt(0)], maxChars)) return undefined;
  let low = 0;
  let high = message.content.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits([attempt(mid)], maxChars)) low = mid;
    else high = mid - 1;
  }
  return attempt(low);
}

/**
 * Turns chat messages (LangChain instances or serialized dicts) into one
 * canonical plain-JSON form. System and unrecognised messages are dropped, the
 * newest `last` are kept, and the compact JSON never exceeds `maxChars`
 * UTF-16 code units: the oldest whole message goes first, then the last
 * message is cut and ended with `…`, then its tool calls are dropped.
 */
export function conversationState(
  messages: readonly unknown[],
  options?: { readonly last?: number; readonly maxChars?: number }
): ConversationMessage[] {
  const last = options?.last ?? DEFAULT_LAST;
  const maxChars = options?.maxChars ?? DEFAULT_MAX_CHARS;
  if (last <= 0) return [];
  const kept = messages
    .map(toMessage)
    .filter((m): m is ConversationMessage => m !== undefined)
    .slice(-last)
    .map((m) => trimmed(m, maxChars));
  while (kept.length > 1 && !fits(kept, maxChars)) kept.shift();
  if (kept.length === 0 || fits(kept, maxChars)) return kept;
  const only = kept[0];
  const fitted =
    fitOne(only, maxChars) ??
    fitOne({ role: only.role, content: only.content }, maxChars);
  return fitted && fits([fitted], maxChars) ? [fitted] : [];
}
