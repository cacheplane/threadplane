// A same-origin proxy between a browser chat UI and an agent on Amazon
// Bedrock AgentCore Runtime.
//
// A browser cannot hold AWS credentials, so it cannot sign a request to the
// runtime. This handler takes the AG-UI POST from your own origin, signs it
// with the server's credentials, forwards it, and streams the reply back.
import { createHash } from 'node:crypto';

import { signRequest } from './sigv4.mjs';

const SESSION_HEADER = 'x-amzn-bedrock-agentcore-runtime-session-id';
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** The data-plane URL that invokes one runtime endpoint. */
export function invocationUrl({ runtimeArn, region, qualifier = 'DEFAULT' }) {
  const url = new URL(`https://bedrock-agentcore.${region}.amazonaws.com/runtimes/${encodeURIComponent(runtimeArn)}/invocations`);
  url.searchParams.set('qualifier', qualifier);
  return url;
}

/**
 * One conversation maps to one runtime session, so every run of a thread
 * reaches the same session. The header must be at least 33 characters and a
 * thread id can be any length, so the id is hashed to a fixed 64.
 */
export function runtimeSessionId(principal, threadId) {
  return createHash('sha256').update(JSON.stringify([principal, threadId])).digest('hex');
}

/** Reads AWS credentials from the standard environment variables. */
export function credentialsFromEnv(env = process.env) {
  return async () => {
    const { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, AWS_SESSION_TOKEN: sessionToken } = env;
    if (!accessKeyId || !secretAccessKey) {
      throw new Error('AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are not set');
    }
    return { accessKeyId, secretAccessKey, sessionToken: sessionToken || undefined };
  };
}

/**
 * @param {object} options
 * @param {string} options.runtimeArn The ARN of the AgentCore runtime.
 * @param {string} options.region The runtime's AWS region.
 * @param {string} [options.qualifier] The runtime endpoint name.
 * @param {string[]} options.allowedOrigins Origins allowed to call the proxy.
 * @param {(req: import('node:http').IncomingMessage, threadId: string) => Promise<string | null>} options.authorizeThread
 *   Verify ownership and return a stable, tenant-scoped user ID, or null to refuse.
 * @param {() => Promise<{accessKeyId: string, secretAccessKey: string, sessionToken?: string}>} [options.credentials]
 *   Resolved for every request so rotated credentials are picked up.
 * @param {number} [options.maxBodyBytes]
 * @param {typeof fetch} [options.fetch]
 * @param {() => Date} [options.now]
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createAgentCoreProxy({
  runtimeArn,
  region,
  qualifier,
  allowedOrigins,
  authorizeThread,
  credentials = credentialsFromEnv(),
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
  fetch: fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  if (!runtimeArn || !region) throw new Error('runtimeArn and region are required');
  if (!allowedOrigins?.length) throw new Error('allowedOrigins must list at least one origin');
  if (typeof authorizeThread !== 'function') throw new Error('authorizeThread is required');
  const target = invocationUrl({ runtimeArn, region, qualifier });
  const origins = new Set(allowedOrigins);

  return async function agentCoreProxy(req, res) {
    const origin = req.headers.origin;
    // A same-origin POST from fetch() carries an Origin header. A request
    // without one, or from any other origin, is refused before any AWS call.
    if (!origin || !origins.has(origin)) return sendJson(res, 403, { error: 'origin_not_allowed' });
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'POST' });

    let body;
    try {
      body = await readBody(req, maxBodyBytes);
    } catch (error) {
      if (error?.code === 'BODY_TOO_LARGE') return sendJson(res, 413, { error: 'body_too_large' });
      return sendJson(res, 400, { error: 'unreadable_body' });
    }

    let threadId;
    try {
      threadId = JSON.parse(body).threadId;
    } catch {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    if (typeof threadId !== 'string' || threadId.length === 0) {
      return sendJson(res, 400, { error: 'thread_id_required' });
    }

    let principal;
    try {
      principal = await authorizeThread(req, threadId);
    } catch {
      return sendJson(res, 503, { error: 'authorization_unavailable' });
    }
    if (typeof principal !== 'string' || !principal.trim()) {
      return sendJson(res, 403, { error: 'thread_access_denied' });
    }
    if (res.destroyed) return;

    // Stop the upstream run's stream when the browser goes away.
    const upstreamAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) upstreamAbort.abort();
    });

    let upstream;
    try {
      const headers = signRequest(
        {
          url: target,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            [SESSION_HEADER]: runtimeSessionId(principal, threadId),
          },
          body,
        },
        await credentials(),
        { region, service: 'bedrock-agentcore', now: now() },
      );
      upstream = await fetchImpl(target, { method: 'POST', headers, body, redirect: 'error', signal: upstreamAbort.signal });
    } catch {
      if (res.destroyed) return;
      // The reason stays on the server: it can name the account or the role.
      return sendJson(res, 502, { error: 'upstream_unreachable' });
    }

    if (!upstream.ok) {
      // AWS error bodies name the account, the ARN and the caller's role.
      await upstream.body?.cancel().catch(() => undefined);
      return sendJson(res, upstream.status === 429 ? 429 : 502, { error: 'upstream_rejected', status: upstream.status });
    }

    res.writeHead(200, {
      'content-type': upstream.headers.get('content-type') ?? 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      // Tells nginx-style reverse proxies not to buffer the event stream.
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();

    try {
      for await (const chunk of upstream.body) {
        if (res.destroyed) break;
        if (!res.write(chunk)) await drainedOrClosed(res);
      }
    } catch {
      // The browser left or the upstream stream broke; either way the
      // response can only be ended. The client reports the dropped stream.
    } finally {
      res.end();
    }
  };
}

/**
 * Waits for the response to accept more data. A response that closes while
 * it is backed up never emits `drain`, so `close` has to end the wait too.
 */
function drainedOrClosed(res) {
  return new Promise((resolve) => {
    const settle = () => {
      res.off('drain', settle);
      res.off('close', settle);
      resolve();
    };
    res.once('drain', settle);
    res.once('close', settle);
  });
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('body too large'), { code: 'BODY_TOO_LARGE' }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload, headers = {}) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(payload));
}
