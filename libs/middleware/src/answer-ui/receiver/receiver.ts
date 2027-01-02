import { HumanMessage, type BaseMessage } from '@langchain/core/messages';
import {
  referencePattern,
  validBinding,
  type ControlStore,
  type VerifiedPrefix,
  type ReceiverBinding,
  type WorkerStore,
} from './types.js';
import { record, validatedJson } from './validation.js';

type Packet = Record<string, unknown>;
type Transport = 'native' | 'agui';

export interface ReceiverOptions {
  readonly prefix?: VerifiedPrefix | null;
  readonly mode: string;
  readonly enabled?: boolean;
}

interface Ingress extends ReceiverOptions {
  readonly transport: Transport;
}

interface Worker extends ReceiverOptions {
  readonly store: WorkerStore;
}

export interface VerifiedControls {
  /** Only call below model tracing and callbacks, inside the provider adapter. */
  providerMessages(messages: BaseMessage[]): BaseMessage[];
}

// Only receiver-issued handles are live. A structurally similar object,
// copied method or message containing JSON cannot establish caller consent.
const snapshots = new WeakMap<
  VerifiedControls,
  { thread: string; branch: string; turn: string; payload: string }
>();

/** Internal to the private provider adapter. */
export function activeSnapshot(controls?: VerifiedControls) {
  return controls && snapshots.get(controls);
}

type Run<T> = (controls: VerifiedControls | undefined) => T | Promise<T>;

const field = 'threadplane_answer_ui';
const reserved = new Set([
  field,
  'threadplaneAnswerUi',
  'threadplane_answer_ui_ref',
  'threadplaneAnswerUiRef',
  'tp_ref',
  'tpRef',
  'tp_mode',
  'tpMode',
  'untrusted_controls',
  'untrustedControls',
  'answer_ui_settings',
  'answerUiSettings',
  'answer_ui_rendered',
  'answerUiRendered',
]);

function pop(holder: unknown, key: string) {
  if (!record(holder) || !Object.hasOwn(holder, key)) return undefined;
  const value = holder[key];
  delete holder[key];
  return value;
}

// Input is the parsed, mutable JSON body. Remove reserved aliases everywhere,
// even on disabled routes and malformed requests, before any public logging.
function scrub(packet: Packet) {
  let found = false;
  const pending: unknown[] = [packet];
  while (pending.length) {
    const item = pending.pop();
    if (Array.isArray(item)) {
      for (const value of item) pending.push(value);
    } else if (record(item)) {
      for (const key of Object.keys(item)) {
        if (reserved.has(key)) {
          found = true;
          delete item[key];
        } else pending.push(item[key]);
      }
    }
  }
  return found;
}

function rootMessage(value: unknown): value is Packet {
  return (
    record(value) &&
    value.subagentRunId == null &&
    value.subagent_run_id == null
  );
}

function matchesRequest(
  packet: Packet,
  transport: Transport,
  prefix: VerifiedPrefix
) {
  if (packet.resume != null || packet.command != null) return false;
  const { binding } = prefix;
  if (transport === 'native') {
    const config = packet.config ?? {};
    if (!record(config)) return false;
    const configurable = config.configurable ?? {};
    if (
      !record(configurable) ||
      ['thread_id', 'checkpoint_id', 'checkpoint_map', 'checkpoint_ns'].some(
        (key) => Object.hasOwn(configurable, key)
      ) ||
      packet.checkpoint_id != null ||
      packet.webhook != null
    )
      return false;
    const target = packet.checkpoint;
    if (
      target != null &&
      (!record(target) ||
        target.checkpoint_id !== binding.branch ||
        Object.keys(target).length !== 1)
    ) {
      return false;
    }
    const messages = record(packet.input) && packet.input.messages;
    if (!Array.isArray(messages) || messages.length !== 1) return false;
    const [last] = messages;
    return (
      rootMessage(last) &&
      last.id === binding.turn &&
      ((last.type === 'human' && last.role == null) ||
        (last.role === 'user' && last.type == null))
    );
  }
  const { messages, forwardedProps } = packet;
  if (
    transport !== 'agui' ||
    packet.threadId !== binding.thread ||
    'forwarded_props' in packet ||
    !record(forwardedProps) ||
    'command' in forwardedProps ||
    !Array.isArray(messages) ||
    messages.length !== prefix.messages.length + 1
  )
    return false;
  const last = messages.at(-1);
  return (
    rootMessage(last) &&
    last.role === 'user' &&
    last.id === binding.turn &&
    prefix.messages.every((saved, i) => {
      const sent = messages[i];
      return (
        rootMessage(sent) &&
        sent.id === saved.id &&
        sent.role === saved.role &&
        sent.content === saved.content
      );
    })
  );
}

function consume(
  packet: Packet,
  { transport, prefix, enabled, mode }: Ingress
) {
  const data = pop(
    transport === 'native' ? packet : packet.forwardedProps,
    field
  );
  if (
    scrub(packet) ||
    enabled !== true ||
    mode !== 'answer-ui' ||
    !prefix ||
    data == null ||
    !matchesRequest(packet, transport, prefix)
  )
    return undefined;
  return validatedJson(data, prefix);
}

async function scoped<T>(
  binding: ReceiverBinding | undefined,
  payload: string | undefined,
  run: Run<T>
) {
  if (!binding || !payload) return run(undefined);
  const { thread, branch, turn } = binding;
  const controls: VerifiedControls = {
    providerMessages(messages) {
      const snapshot = activeSnapshot(this);
      if (!snapshot) return messages;
      for (let i = messages.length - 1; i >= 0; i--) {
        const human = messages[i];
        if (human.type !== 'human') continue;
        if (human.id !== snapshot.turn) return messages;
        const parts =
          typeof human.content === 'string'
            ? [{ type: 'text' as const, text: human.content }]
            : human.content;
        const note = {
          type: 'text' as const,
          text: '{"untrusted_controls":' + snapshot.payload + '}',
        };
        const copy = new HumanMessage({
          ...human.lc_kwargs,
          id: human.id,
          content: [...parts, note],
        });
        return [...messages.slice(0, i), copy, ...messages.slice(i + 1)];
      }
      return messages;
    },
  };
  snapshots.set(controls, { thread, branch, turn, payload });
  try {
    return await run(controls);
  } finally {
    snapshots.delete(controls);
  }
}

/** Strip and consume before an in-process graph or bridge. Await the full stream in run. */
export async function receiveControls<T>(
  packet: Packet,
  options: Ingress,
  run: Run<T>
): Promise<T> {
  const payload = consume(packet, options);
  return scoped(options.prefix?.binding, payload, run);
}

/** Dispatch only an opaque ticket. Set deferred only for a durable enqueue
 * that rejects on failure. Otherwise hold the callback through redemption. */
export async function queueControls<T>(
  packet: Packet,
  options: Ingress & {
    readonly store: ControlStore;
    readonly deferred?: boolean;
  },
  dispatch: (reference: string | undefined) => T | Promise<T>
): Promise<T> {
  const { prefix, transport, store } = options;
  const payload = consume(packet, options);
  if (!prefix || !payload) return dispatch(undefined);
  const carrier = transport === 'native' ? packet.input : packet.forwardedProps;
  if (!record(carrier)) return dispatch(undefined);
  let reference: string | undefined;
  try {
    reference = await store.issue(prefix.binding, payload);
  } catch {
    // Store unavailability must not block the ordinary answer.
  }
  if (typeof reference !== 'string' || !referencePattern.test(reference))
    return dispatch(undefined);
  carrier.tp_ref = reference;
  if (transport === 'native')
    packet.checkpoint = { checkpoint_id: prefix.binding.branch };
  let dispatched = false;
  try {
    const result = await dispatch(reference);
    dispatched = true;
    return result;
  } finally {
    delete carrier.tp_ref;
    if (!dispatched || options.deferred !== true) {
      try {
        await store.revoke(prefix.binding, reference);
      } catch {
        // TTL remains authoritative during a store outage.
      }
    }
  }
}

/** Revalidate against independently authorized, committed history at execution. */
export async function workerControls<T>(
  reference: unknown,
  options: Worker,
  run: Run<T>
): Promise<T> {
  const { enabled, mode, prefix, store } = options;
  let payload: string | undefined;
  if (
    enabled === true &&
    mode === 'answer-ui' &&
    prefix &&
    validBinding(prefix.binding) &&
    typeof reference === 'string' &&
    referencePattern.test(reference)
  ) {
    try {
      payload = validatedJson(
        await store.redeem(prefix.binding, reference),
        prefix
      );
    } catch {
      // Never fall back to a client value or expose broker errors.
    }
  }
  return scoped(prefix?.binding, payload, run);
}

/** Strip and consume a private queue packet before handing it to a bridge. */
export async function dequeueControls<T>(
  packet: Packet,
  options: Worker & Ingress,
  run: Run<T>
): Promise<T> {
  const { transport, prefix } = options;
  const reference = pop(
    transport === 'native' ? packet.input : packet.forwardedProps,
    'tp_ref'
  );
  if (
    scrub(packet) ||
    !prefix ||
    !matchesRequest(packet, transport, prefix) ||
    (transport === 'native' && packet.checkpoint == null)
  )
    return run(undefined);
  return workerControls(reference, options, run);
}
