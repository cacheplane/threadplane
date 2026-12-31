import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteControlStore } from './sqlite.js';

const binding = {
  principal: 'alice',
  worker: 'writer',
  deployment: 'dev',
  thread: 'thread',
  branch: 'head',
  turn: 'next',
};
const payload = JSON.stringify({ marker: 'PRIVATE-52598546' });
const directories: string[] = [];

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'tp-store-'));
  directories.push(directory);
  const path = join(directory, 'store.db');
  let now = Date.now();
  const options = {
    path,
    key: randomBytes(32),
    worker: 'writer',
    deployment: 'dev',
    capacity: 1,
    clock: () => now,
  };
  return {
    options,
    path,
    store: new SqliteControlStore(options),
    expire() {
      now += 60_000;
    },
  };
}

afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true });
});

describe('SqliteControlStore', () => {
  it('survives reopening, authenticates the worker and never stores plaintext', async () => {
    const { store, path, options } = fixture();
    const ref = await store.issue(binding, payload);
    assert(ref);
    expect(ref).toMatch(/^[a-f0-9]{64}$/);
    for (const secret of [
      'PRIVATE-52598546',
      ref,
      binding.principal,
      options.key,
    ]) {
      expect(readFileSync(path).includes(secret)).toBe(false);
    }
    const second = new SqliteControlStore(options);
    expect(await second.issue(binding, payload)).toBeUndefined();
    for (const field of Object.keys(binding)) {
      const wrong = { ...binding, [field]: 'someone-else' };
      expect(await second.redeem(wrong, ref)).toBeUndefined();
      await second.revoke(wrong, ref);
    }
    for (const changed of [
      { key: randomBytes(32) },
      { deployment: 'other' },
      { worker: 'other' },
    ]) {
      const wrong = new SqliteControlStore({ ...options, ...changed });
      expect(await wrong.redeem(binding, ref)).toBeUndefined();
      await wrong.revoke(binding, ref);
    }
    expect(await second.redeem(binding, ref)).toEqual(JSON.parse(payload));
    expect(await store.redeem(binding, ref)).toBeUndefined();
    expect(await store.size()).toBe(0);
  });

  it('enforces the byte cap and the exclusive expiry deadline', async () => {
    const { store, expire } = fixture();
    expect(await store.issue(binding, '🎛'.repeat(2049))).toBeUndefined();
    const ref = await store.issue(binding, payload);
    assert(ref);
    expire();
    expect(await store.redeem(binding, ref)).toBeUndefined();
    expect(await store.issue(binding, payload)).toBeDefined();
    expire();
    await store.sweep();
    expect(await store.size()).toBe(0);
  });

  it('authenticates ciphertext and expiration', async () => {
    const { store, path } = fixture();
    const ref = await store.issue(binding, payload);
    assert(ref);
    const db = new DatabaseSync(path);
    try {
      db.exec('UPDATE answer_ui_controls_v1 SET expires=expires-1');
      expect(await store.redeem(binding, ref)).toBeUndefined();
      db.exec(
        'UPDATE answer_ui_controls_v1 SET expires=expires+1, sealed=randomblob(length(sealed))'
      );
      expect(await store.redeem(binding, ref)).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('requires a persistent path, positive capacity and a 32-byte key', () => {
    const { options } = fixture();
    for (const invalid of [
      { path: ':memory:' },
      { capacity: 0 },
      { key: randomBytes(16) },
      { worker: '' },
    ]) {
      expect(
        () => new SqliteControlStore({ ...options, ...invalid })
      ).toThrow();
    }
  });
});
