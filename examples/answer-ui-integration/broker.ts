import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { once } from 'node:events';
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
  readonly entries = new Map<
    string,
    Binding & { value: number | object; expires: number }
  >();
  readonly outcomes: number[] = [];
  unavailable = false;
  skew = 0;
  readonly capacity = 16;

  sweep() {
    for (const [key, entry] of this.entries) {
      if (entry.expires <= Date.now() + this.skew) this.entries.delete(key);
    }
  }

  issue(binding: Binding, value: number | object) {
    this.sweep();
    if (this.unavailable || this.entries.size >= this.capacity) return;
    const ref = secret();
    this.entries.set(ref, {
      ...binding,
      value,
      expires: Date.now() + this.skew + 60_000,
    });
    return ref;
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
    this.sweep();
    const item = this.entries.get(ref);
    const expected = { ...position, ...scope };
    const found =
      item &&
      (Object.keys(expected) as (keyof Binding)[]).every(
        (k) => item[k] === expected[k]
      );
    const status = this.unavailable ? 503 : found ? 200 : 404;
    this.outcomes.push(status);
    // One atomic step on this single event loop, before any I/O.
    if (status === 200) this.entries.delete(ref);
    res.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    });
    res.end(
      status === 200
        ? JSON.stringify(
            typeof item?.value === 'number'
              ? { value: item.value }
              : { controls: item?.value }
          )
        : '{}'
    );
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
  const ref = broker.issue(binding, marker());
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
    assert.ok(broker.issue(binding, marker()));
  assert.equal(broker.issue(binding, marker()), undefined);
  broker.skew = 60_000;
  broker.sweep();
  assert.equal(broker.entries.size, 0);
  broker.skew = 0;
  broker.workers.delete(owner);
  console.log(
    'Broker passed identity, branch, replay, concurrent redemption, capacity and expiry checks.'
  );
}
