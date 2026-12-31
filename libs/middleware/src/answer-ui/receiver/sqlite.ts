import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import {
  MAX_BYTES,
  referencePattern,
  text,
  validBinding,
  type ReceiverBinding,
  type ControlStore,
} from './types.js';

export interface SqliteControlStoreOptions {
  /** Absolute path inside a private directory on a single host. */
  readonly path: string;
  /** Dedicated 32 random bytes shared only by the ingress and this worker. */
  readonly key: Uint8Array;
  readonly deployment: string;
  readonly worker: string;
  readonly capacity?: number;
  /** Epoch milliseconds. Only override for deterministic tests. */
  readonly clock?: () => number;
}

const ttl = 60_000;

// Same UTF-8 JSON tuple, binary lookup digest and AES-GCM layout as sqlite.py.
// A stolen database contains neither a usable ticket nor the binding fields.
function lookup(b: ReceiverBinding, reference: string): Buffer {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'answer-ui-v1',
        b.principal,
        b.deployment,
        b.worker,
        b.thread,
        b.branch,
        b.turn,
        reference,
      ])
    )
    .digest();
}

function aad(id: Buffer, expires: number): Buffer {
  return Buffer.concat([id, Buffer.from(String(expires))]);
}

/** Short-lived, one-use handoff between trusted processes on one machine. */
export class SqliteControlStore implements ControlStore {
  readonly #path: string;
  readonly #key: Buffer;
  readonly #deployment: string;
  readonly #worker: string;
  readonly #capacity: number;
  readonly #clock: () => number;

  constructor({
    path,
    key,
    worker,
    deployment,
    capacity = 128,
    clock = Date.now,
  }: SqliteControlStoreOptions) {
    if (
      !isAbsolute(path) ||
      !(key instanceof Uint8Array) ||
      key.byteLength !== 32 ||
      !text(worker, 256) ||
      !text(deployment, 256) ||
      !Number.isSafeInteger(capacity) ||
      capacity < 1
    ) {
      throw new Error('Invalid private control store configuration');
    }
    this.#path = path;
    this.#key = Buffer.from(key);
    this.#worker = worker;
    this.#deployment = deployment;
    this.#capacity = capacity;
    this.#clock = clock;
  }

  #accepts(binding: ReceiverBinding) {
    return (
      validBinding(binding) &&
      binding.worker === this.#worker &&
      binding.deployment === this.#deployment
    );
  }

  // Acquire the write lock before checking capacity or reading a row. Return
  // the result only after commit. Yield to the event loop between lock retries.
  async #transaction<T>(run: (db: DatabaseSync, now: number) => T): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const db = new DatabaseSync(this.#path);
      try {
        db.exec(`PRAGMA busy_timeout = 0;
          BEGIN IMMEDIATE;
          CREATE TABLE IF NOT EXISTS answer_ui_controls_v1 (
            id BLOB PRIMARY KEY NOT NULL, expires INTEGER NOT NULL, sealed BLOB NOT NULL
          )`);
        const now = this.#clock();
        if (!Number.isSafeInteger(now))
          throw new Error('Invalid control store clock');
        db.prepare('DELETE FROM answer_ui_controls_v1 WHERE expires <= ?').run(
          now
        );
        const result = run(db, now);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        // SQLite rolls back any open transaction on close.
        if (attempt >= 5 || (error as { errcode?: number }).errcode !== 5) {
          throw new Error('Control store unavailable');
        }
      } finally {
        db.close();
      }
      await delay(10);
    }
  }

  async issue(
    binding: ReceiverBinding,
    payload: string
  ): Promise<string | undefined> {
    if (
      !this.#accepts(binding) ||
      typeof payload !== 'string' ||
      Buffer.byteLength(payload) > MAX_BYTES
    ) {
      return undefined;
    }
    const reference = randomBytes(32).toString('hex');
    const id = lookup(binding, reference);
    return this.#transaction((db, now) => {
      if (count(db) >= this.#capacity) return undefined;
      const expires = now + ttl;
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', this.#key, nonce);
      cipher.setAAD(aad(id, expires));
      const sealed = Buffer.concat([
        nonce,
        cipher.update(payload, 'utf8'),
        cipher.final(),
        cipher.getAuthTag(),
      ]);
      db.prepare(
        'INSERT INTO answer_ui_controls_v1 (id, expires, sealed) VALUES (?, ?, ?)'
      ).run(id, expires, sealed);
      return reference;
    });
  }

  async #take(
    binding: ReceiverBinding,
    reference: string
  ): Promise<string | undefined> {
    if (
      !this.#accepts(binding) ||
      typeof reference !== 'string' ||
      !referencePattern.test(reference)
    ) {
      return undefined;
    }
    const id = lookup(binding, reference);
    return this.#transaction((db, now) => {
      const row = db
        .prepare(
          'SELECT expires, sealed FROM answer_ui_controls_v1 WHERE id = ?'
        )
        .get(id);
      if (
        !row ||
        typeof row.expires !== 'number' ||
        row.expires > now + ttl ||
        !(row.sealed instanceof Uint8Array) ||
        row.sealed.length < 28 ||
        row.sealed.length > MAX_BYTES + 28
      )
        return undefined;
      const sealed = row.sealed;
      let payload: string;
      try {
        const cipher = createDecipheriv(
          'aes-256-gcm',
          this.#key,
          sealed.subarray(0, 12)
        );
        cipher.setAAD(aad(id, row.expires));
        cipher.setAuthTag(sealed.subarray(-16));
        payload = Buffer.concat([
          cipher.update(sealed.subarray(12, -16)),
          cipher.final(),
        ]).toString('utf8');
      } catch {
        // A bad worker key cannot consume or revoke a valid ticket.
        return undefined;
      }
      db.prepare('DELETE FROM answer_ui_controls_v1 WHERE id = ?').run(id);
      return payload;
    });
  }

  async redeem(binding: ReceiverBinding, reference: string): Promise<unknown> {
    const payload = await this.#take(binding, reference);
    if (payload === undefined) return undefined;
    try {
      return JSON.parse(payload);
    } catch {
      return undefined;
    }
  }

  async revoke(binding: ReceiverBinding, reference: string): Promise<void> {
    await this.#take(binding, reference);
  }

  /** Schedule periodic cleanup also during idle intervals. */
  async sweep(): Promise<void> {
    await this.#transaction(() => undefined);
  }

  async size(): Promise<number> {
    return this.#transaction(count);
  }
}

function count(db: DatabaseSync): number {
  return Number(
    db.prepare('SELECT count(*) AS size FROM answer_ui_controls_v1').get()?.size
  );
}
