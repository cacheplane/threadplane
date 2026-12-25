import type { RunAgentInput } from '@ag-ui/client';
import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export function deadline(ms: number, message: string) {
  return async function bounded<T>(promise: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}

type Bound = ReturnType<typeof deadline>;
type RunPath = '/input' | '/auxiliary' | '/session' | '/state' | '/children';

async function listen<T>(
  path: RunPath | '/events' | '/interrupt' | '/tools',
  bounded: Bound,
  handle: (
    request: IncomingMessage,
    response: ServerResponse,
    accept: (exchange: T) => void
  ) => Promise<void>
) {
  const exchanges: T[] = [];
  const arrivals = new Map<number, ReturnType<typeof deferred<T>>>();
  const server = createServer((request, response) =>
    handle(request, response, (exchange) => {
      exchanges.push(exchange);
      arrivals.get(exchanges.length - 1)?.resolve(exchange);
    })
  );
  server.listen(0, '127.0.0.1');
  const listening = once(server, 'listening');
  await (path === '/events' ? listening : bounded(listening));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`,
    exchanges,
    next(index = 0) {
      if (exchanges[index]) return Promise.resolve(exchanges[index]);
      // Tools accept a single waiter per index. Other callers share a promise.
      const pending = path === '/tools' ? undefined : arrivals.get(index);
      const arrival = pending ?? deferred<T>();
      arrivals.set(index, arrival);
      return bounded(arrival.promise);
    },
    async close() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await bounded(closed);
    },
  };
}

// Leave the stream open until the reader cancels or the test sends EOF.
function flush(response: ServerResponse, status = 200, headers = {}) {
  response.writeHead(status, {
    'content-type': 'text/event-stream',
    ...headers,
  });
  response.flushHeaders();
}

function sender(response: ServerResponse) {
  return (...events: unknown[]) => {
    for (const event of events)
      response.write(`data: ${JSON.stringify(event)}\n\n`);
  };
}

export interface ToolExchange {
  body: RunAgentInput;
  response: ServerResponse;
  send(...events: unknown[]): void;
}

export function serveTools(bounded: Bound) {
  return listen<ToolExchange>(
    '/tools',
    bounded,
    async (request, response, accept) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      flush(response);
      accept({
        body: JSON.parse(Buffer.concat(chunks).toString()),
        response,
        send: sender(response),
      });
    }
  );
}

export interface MessageExchange<Body = RunAgentInput> {
  body: Body;
  closed: Promise<void>;
  send(...events: unknown[]): void;
}

export interface Exchange<Body = RunAgentInput> extends MessageExchange<Body> {
  response: ServerResponse;
}

export interface InterruptExchange extends Exchange {
  isClosed: boolean;
}

export function serveInterrupt(bounded: Bound) {
  return listen<InterruptExchange>(
    '/interrupt',
    bounded,
    async (request, response, accept) => {
      const closed = deferred<void>();
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const exchange = {
        body: JSON.parse(Buffer.concat(chunks).toString()),
        response,
        closed: closed.promise,
        isClosed: false,
        send: sender(response),
      };
      response.once('close', () => {
        exchange.isClosed = true;
        closed.resolve();
      });
      flush(response);
      accept(exchange);
    }
  );
}

function serveStream<Body, T>(
  path: RunPath | '/events',
  bounded: Bound,
  capture: (exchange: Exchange<Body>, request: IncomingMessage) => T,
  status = 200,
  headers: Record<string, string> = {}
) {
  return listen<T>(path, bounded, async (request, response, accept) => {
    const closed = deferred<void>();
    if (path === '/input') response.once('close', () => closed.resolve());
    else response.on('close', () => closed.resolve());
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const exchange = capture(
      {
        body: JSON.parse(Buffer.concat(chunks).toString()),
        response,
        closed: closed.promise,
        send: sender(response),
      },
      request
    );
    flush(response, status, headers);
    accept(exchange);
  });
}

export function serveRun<Body = RunAgentInput>(path: RunPath, bounded: Bound) {
  return serveStream(path, bounded, (exchange: Exchange<Body>) => exchange);
}

export function serveMessages(bounded: Bound) {
  return serveStream(
    '/events',
    bounded,
    ({ body, closed, send }: Exchange) => ({
      body,
      closed,
      send,
    })
  );
}

export function httpFixture() {
  const bounded = deadline(1500, 'HTTP milestone timed out');
  return {
    bounded,
    serve: (status = 200, headers: Record<string, string> = {}) =>
      serveStream(
        '/events',
        bounded,
        (exchange, request) => ({
          request,
          ...exchange,
        }),
        status,
        headers
      ),
  };
}
