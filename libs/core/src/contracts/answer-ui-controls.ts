import type { Message } from './message.js';

// Match the ingress protocol, including names used by older clients.
const reserved = [
  'threadplane_answer_ui', 'threadplaneAnswerUi',
  'threadplane_answer_ui_ref', 'threadplaneAnswerUiRef',
  'tp_ref', 'tpRef', 'tp_mode', 'tpMode',
  'untrusted_controls', 'untrustedControls',
  'answer_ui_settings', 'answerUiSettings',
  'answer_ui_rendered', 'answerUiRendered',
];

/**
 * @internal Remove reserved fields at an SDK-owned record boundary. Do not
 * walk nested app data, tool results or text. Leave validation and ownership
 * to the adapter, and never invoke a reserved getter.
 */
export function ɵwithoutAnswerUiFields<T>(value: T): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  if (!reserved.some((key) => Object.hasOwn(value, key))) return value;
  const fields = Object.getOwnPropertyDescriptors(value);
  for (const key of reserved) Reflect.deleteProperty(fields, key);
  return Object.create(prototype, fields);
}

/** Declare only on an endpoint verified to strip v1 controls before creating a run. */
export interface AnswerUiReceiver {
  readonly version: 1;
  readonly verified: true;
  /** Disable a receiver immediately, including between admission and dispatch. */
  readonly enabled?: () => boolean;
  /** The application's current presentation preference, read once per turn. */
  readonly mode?: () => string;
}

export interface AnswerUiControlTurn {
  readonly messages: readonly Message[];
  readonly turnId: string;
  readonly mode: string;
  readonly target?: string;
}

interface Block {
  readonly message: string;
  readonly block: number;
  readonly controls: readonly {
    readonly label: string;
    readonly value: number | boolean | string;
    readonly saidSince?: number;
  }[];
}

export interface AnswerUiControlSnapshot {
  readonly settings: readonly Block[];
  readonly rendered?: {
    readonly message: string;
    readonly changed: boolean;
    readonly controls: readonly string[];
  };
}

/** A mounted Answer UI renderer. Only authorized, public controls belong here. */
export interface AnswerUiControlSource {
  enabled?(turn: AnswerUiControlTurn): boolean;
  capture(turn: AnswerUiControlTurn): AnswerUiControlSnapshot | undefined;
  advance?(turn: AnswerUiControlTurn): void;
}

export interface AnswerUiControls {
  readonly version: 1;
  register(source: AnswerUiControlSource): () => void;
}

const text = (s: unknown, limit: number): s is string =>
  typeof s === 'string' && !!s.trim() && s.length <= limit;
const only = (o: object, names: string[]) =>
  Object.keys(o).every((k) => names.includes(k));
const index = (n: number) => Number.isSafeInteger(n) && n >= 0;

function eligible(block: Block) {
  if (
    !only(block, ['message', 'block', 'controls']) ||
    !text(block.message, 256) ||
    !index(block.block) ||
    !Array.isArray(block.controls) ||
    !block.controls.length ||
    block.controls.length > 24
  )
    return false;
  const seen = new Set<string>();
  return block.controls.every((control) => {
    if (
      !only(control, ['label', 'value', 'saidSince']) ||
      !text(control.label, 160) ||
      seen.has(control.label) ||
      (control.saidSince !== undefined && !index(control.saidSince))
    )
      return false;
    seen.add(control.label);
    return (
      typeof control.value === 'boolean' ||
      Number.isFinite(control.value) ||
      text(control.value, 160)
    );
  });
}

// Reject ambiguous IDs, partial replies and earlier versions of a replaced source.
function sources(messages: readonly Message[]) {
  const result = new Map<string, Message | undefined>();
  for (const message of messages) {
    result.set(
      message.id,
      !result.has(message.id) &&
        message.role === 'assistant' &&
        message.delivery?.phase === 'complete' &&
        message.delivery.outcome === 'success'
        ? message
        : undefined
    );
  }
  return result;
}

async function envelope(
  data: AnswerUiControlSnapshot,
  messages: readonly Message[]
) {
  const encoder = new TextEncoder();
  const available = sources(messages);
  const hashes = new Map<string, string>();
  async function revision(id: string) {
    const source = available.get(id);
    if (!source) return undefined;
    const saved = hashes.get(id);
    if (saved) return saved;
    const digest = await crypto.subtle.digest(
      'SHA-256',
      encoder.encode(source.content)
    );
    const hex = Array.from(new Uint8Array(digest), (n) =>
      n.toString(16).padStart(2, '0')
    ).join('');
    hashes.set(id, hex);
    return hex;
  }
  const last = data.rendered;
  let rendered;
  if (
    last &&
    last.message === messages.at(-1)?.id &&
    text(last.message, 256) &&
    only(last, ['message', 'controls', 'changed']) &&
    typeof last.changed === 'boolean' &&
    Array.isArray(last.controls) &&
    last.controls.length > 0 &&
    last.controls.length <= 7 &&
    new Set(last.controls).size === last.controls.length &&
    last.controls.every((kind) =>
      ['number', 'toggle', 'choice', 'action', 'drag', 'scrub'].includes(kind)
    )
  ) {
    const hash = await revision(last.message);
    if (hash) rendered = { ...last, revision: hash };
  }
  const settings: (Block & { revision: string })[] = [];
  const packet = { version: 1, ...(rendered && { rendered }), settings };
  const keys = new Set<string>();
  for (const block of data.settings.slice().reverse()) {
    if (!available.get(block.message) || !eligible(block)) continue;
    const key = JSON.stringify([block.message, block.block]);
    if (keys.has(key)) return undefined;
    keys.add(key);
    const hash = await revision(block.message);
    if (!hash) continue;
    settings.unshift({ ...block, revision: hash });
    if (encoder.encode(JSON.stringify(packet)).byteLength > 8192)
      settings.shift();
    if (settings.length === 8) break;
  }
  return settings.length || rendered ? packet : undefined;
}

/** @internal A one-shot private read. Never put it into snapshots or run options. */
export interface ɵAnswerUiAdmission {
  current(): boolean;
  read(): Promise<Awaited<ReturnType<typeof envelope>>>;
}

/** @internal One owner per session. A conflicting view disables automatic sync. */
export function ɵcreateAnswerUiControls(receiver?: AnswerUiReceiver) {
  if (receiver?.version !== 1 || receiver.verified !== true) return undefined;
  const registrations = new Map<AnswerUiControlSource, number>();
  let disposed = false;
  let epoch = 0;
  const hook: AnswerUiControls = Object.freeze({
    version: 1 as const,
    register(source: AnswerUiControlSource) {
      if (disposed) return () => undefined;
      const count = registrations.get(source) ?? 0;
      if (!count) epoch++;
      registrations.set(source, count + 1);
      let active = true;
      return () => {
        if (!active || disposed) return;
        active = false;
        const remaining = (registrations.get(source) ?? 1) - 1;
        if (remaining) registrations.set(source, remaining);
        else {
          registrations.delete(source);
          epoch++;
        }
      };
    },
  });
  return {
    hook,
    dispose() {
      disposed = true;
      epoch++;
      registrations.clear();
    },
    admit(
      messages: readonly Message[],
      turnId: string,
      target?: string,
      mode?: string
    ): ɵAnswerUiAdmission | undefined {
      const current = ++epoch;
      if (disposed || registrations.size !== 1 || !text(turnId, 256))
        return undefined;
      const source = registrations.keys().next().value;
      if (!source) return undefined;
      try {
        const turn = Object.freeze({
          messages: Object.freeze(messages.slice()),
          turnId,
          ...(target && { target }),
          mode: receiver.mode ? receiver.mode() : mode ?? 'answer-ui',
        });
        const enabled = () =>
          current === epoch &&
          !disposed &&
          (mode === undefined || mode === turn.mode) &&
          turn.mode === 'answer-ui' &&
          receiver.version === 1 &&
          receiver.verified === true &&
          (!receiver.enabled || receiver.enabled() === true) &&
          (!source.enabled || source.enabled(turn) === true);
        let captured: AnswerUiControlSnapshot | undefined;
        try {
          if (enabled()) captured = structuredClone(source.capture(turn));
        } finally {
          source.advance?.(turn);
        }
        if (
          !captured ||
          !only(captured, ['settings', 'rendered']) ||
          !Array.isArray(captured.settings)
        )
          return undefined;
        let used = false;
        return {
          current() {
            try {
              return enabled();
            } catch {
              return false;
            }
          },
          async read() {
            if (used) return undefined;
            used = true;
            try {
              if (!enabled()) return undefined;
              const packet = await envelope(captured, turn.messages);
              return enabled() ? packet : undefined;
            } catch {
              return undefined;
            }
          },
        };
      } catch {
        // Optional UI must never prevent an ordinary user turn.
        return undefined;
      }
    },
  };
}
