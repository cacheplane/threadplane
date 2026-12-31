import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteControlStore } from '@threadplane/middleware/answer-ui/receiver';
import { z } from 'zod';

export const secret = () => randomBytes(32).toString('hex');
export const marker = () => randomInt(10_000_000, 99_999_999);
export const http = globalThis.fetch.bind(globalThis);

export async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>
) {
  const failures: Error[] = [];
  const server = createServer((req, res) => {
    handler(req, res).catch((error) => {
      failures.push(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    url: 'http://127.0.0.1:' + address.port,
    failures,
    async close() {
      const closing = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closing;
    },
  };
}

export async function body(req: IncomingMessage) {
  let text = '';
  for await (const chunk of req) {
    text += chunk.toString('utf8');
    assert.ok(text.length < 131072);
  }
  return JSON.parse(text);
}

const position = z.object({ thread: z.string(), turn: z.string() });
const redemption = position
  .extend({ ref: z.string(), branch: z.string() })
  .strict();
const observed = position.extend({
  digest: z.string().length(64).nullable(),
  mode: z.string().optional(),
});
type Scope = { principal: string; deployment: string; worker: string };
type Binding = Scope & z.infer<typeof position> & { branch: string };

// Synthetic application store. A credential identifies one worker with one
// fixed principal and deployment. The queue receives only a ticket.
export class Broker {
  readonly workers = new Map<string, Scope>();
  readonly seen: (z.infer<typeof observed> & Scope)[] = [];
  readonly directory = mkdtempSync(join(tmpdir(), 'answer-ui-broker-'));
  private readonly stores = new Map<string, SqliteControlStore>();
  readonly outcomes: number[] = [];
  unavailable = false;
  skew = 0;
  readonly capacity = 16;

  private store({ worker, deployment }: Scope) {
    let store = this.stores.get(worker);
    if (!store) {
      store = new SqliteControlStore({
        path: join(this.directory, randomUUID() + '.db'),
        key: randomBytes(32),
        worker,
        deployment,
        capacity: this.capacity,
        clock: () => Date.now() + this.skew,
      });
      this.stores.set(worker, store);
    }
    return store;
  }

  async size() {
    const counts = await Promise.all(
      [...this.stores.values()].map((store) => store.size())
    );
    return counts.reduce((sum, count) => sum + count, 0);
  }

  close() {
    rmSync(this.directory, { recursive: true, force: true });
  }

  async issue(binding: Binding, value: number | object) {
    if (this.unavailable) return;
    const payload = typeof value === 'number' ? { value } : { controls: value };
    return this.store(binding).issue(binding, JSON.stringify(payload));
  }

  revoke(binding: Binding, reference: string) {
    return this.store(binding).revoke(binding, reference);
  }

  handle = async (req: IncomingMessage, res: ServerResponse) => {
    const scope = this.workers.get(req.headers.authorization ?? '');
    if (!scope || req.method !== 'POST') {
      res.writeHead(401).end();
      return;
    }
    const data = await body(req);
    if (req.url === '/observed') {
      this.seen.push({ ...observed.parse(data), ...scope });
      res.writeHead(204).end();
      return;
    }
    const request = redemption.safeParse(data);
    if (req.url !== '/redeem' || !request.success) {
      res.writeHead(400).end();
      return;
    }
    const { ref, ...position } = request.data;
    const result = this.unavailable
      ? undefined
      : await this.store(scope).redeem({ ...position, ...scope }, ref);
    const status = this.unavailable ? 503 : result === undefined ? 404 : 200;
    this.outcomes.push(status);
    res.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    });
    res.end(status === 200 ? JSON.stringify(result) : '{}');
  };
}

export async function checkBroker(broker: Broker, url: string) {
  const scope = {
    principal: randomUUID(),
    deployment: randomUUID(),
    worker: randomUUID(),
  };
  const identity = {
    thread: randomUUID(),
    turn: randomUUID(),
    branch: randomUUID(),
  };
  const binding = { ...identity, ...scope };
  const owner = 'Bearer ' + secret();
  broker.workers.set(owner, scope);
  const ref = await broker.issue(binding, marker());
  const redeem = async (changes = {}, authorization = owner) => {
    const response = await http(url + '/redeem', {
      method: 'POST',
      headers: { authorization },
      redirect: 'error',
      body: JSON.stringify({ ref, ...identity, ...changes }),
    });
    await response.body?.cancel();
    return response.status;
  };
  assert.equal(await redeem({}, 'unknown'), 401);
  for (const key of Object.keys(scope)) {
    const other = 'Bearer ' + secret();
    broker.workers.set(other, { ...scope, [key]: randomUUID() });
    assert.equal(await redeem({}, other), 404);
    broker.workers.delete(other);
  }
  for (const key of ['ref', ...Object.keys(identity)]) {
    assert.equal(await redeem({ [key]: randomUUID() }), 404);
  }
  assert.deepEqual(
    (await Promise.all([redeem(), redeem()])).sort(),
    [200, 404]
  );
  assert.equal(await redeem(), 404);
  for (let i = 0; i < broker.capacity; i++)
    assert.ok(await broker.issue(binding, marker()));
  assert.equal(await broker.issue(binding, marker()), undefined);
  broker.skew = 60_000;
  assert.equal(await broker.size(), 0);
  broker.skew = 0;
  broker.workers.delete(owner);
  console.log(
    'Broker passed identity, branch, replay, concurrent redemption, capacity and expiry checks.'
  );
}
