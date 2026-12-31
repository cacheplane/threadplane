/** All fields are resolved by the trusted host. Branch is the exact parent checkpoint. */
export interface ReceiverBinding {
  readonly principal: string;
  readonly deployment: string;
  readonly worker: string;
  readonly thread: string;
  readonly branch: string;
  readonly turn: string;
}

export interface ReceiverMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface ReceiverControl {
  readonly label: string;
  readonly kind: 'number' | 'toggle' | 'choice' | 'action' | 'drag' | 'scrub';
  readonly options?: readonly string[];
}

/** Completed, public root writer output and its eligible authored controls. */
export interface ReceiverSource {
  readonly binding: ReceiverBinding;
  readonly message: string;
  readonly revision: string;
  readonly blocks: Readonly<Record<number, readonly ReceiverControl[]>>;
}

/** Authorized, committed history and root-to-parent lineage, before input merge. */
export interface VerifiedPrefix {
  readonly binding: ReceiverBinding;
  readonly messages: readonly ReceiverMessage[];
  readonly ancestry: readonly string[];
  readonly sources: readonly ReceiverSource[];
}

export interface WorkerStore {
  /** Authenticate the worker and match all six fields before consuming once. */
  redeem(binding: ReceiverBinding, reference: string): Promise<unknown>;
}

export interface ControlStore extends WorkerStore {
  issue(binding: ReceiverBinding, payload: string): Promise<string | undefined>;
  revoke(binding: ReceiverBinding, reference: string): Promise<void>;
}

export const MAX_BYTES = 8192;
export const referencePattern = /^[0-9a-f]{64}$/;

export function text(value: unknown, limit = 160): value is string {
  return (
    typeof value === 'string' &&
    value.length <= limit &&
    !!value.trim() &&
    !/[\p{Cc}\p{Cs}]/u.test(value)
  );
}

export function validBinding(binding: ReceiverBinding): boolean {
  return (
    !!binding &&
    [
      binding.principal,
      binding.deployment,
      binding.worker,
      binding.thread,
      binding.branch,
      binding.turn,
    ].every((value) => text(value, 256))
  );
}
