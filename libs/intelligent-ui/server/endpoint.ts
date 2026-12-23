import type { RequestListener } from 'node:http';
import { z } from 'zod';
import { safeError } from './openai';
import { followUpPrompt, repairPrompt } from './profile';
import { followUpRequest } from '../src/follow-up';
import { compileEvents, type ModelEvent } from './stream';
import type { LiveEvent } from '../src/live';
import {
  recentQuestions,
  reviewRequest,
  validatedReview,
  type ReviewRequest,
  type Review,
} from '../src/review';

const request = z.strictObject({
  prompt: z.string().trim().min(1).max(800),
  hooks: z.literal(true).optional(),
  jsx: z.boolean().optional(),
});
const repairRequest = request.extend({
  hooks: z.literal(true),
  jsx: z.literal(true),
  source: z.string().trim().min(1).max(16384),
  diagnostic: z.string().trim().min(1).max(800),
  followUps: recentQuestions.optional(),
});
type Generate = (
  prompt: string,
  signal: AbortSignal,
  hooks?: boolean,
  jsx?: boolean
) => Promise<AsyncIterable<ModelEvent>>;

/** A single local experiment at a time. Never mount on a public server. */
export function createEndpoint(
  generate: Generate,
  review?: (request: ReviewRequest, signal: AbortSignal) => Promise<Review>
): RequestListener {
  let busy = false;
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const reject = (status: number) => {
      res.writeHead(status);
      res.end();
    };
    const host = '127.0.0.1:' + req.socket.localPort;
    if (
      req.socket.remoteAddress !== '127.0.0.1' ||
      req.headers.host !== host ||
      req.headers.origin !== 'http://' + host
    )
      return reject(403);
    if (req.method !== 'POST') return reject(405);
    const repair = req.url === '/repair';
    const continuing = req.url === '/follow-up';
    const checking = req.url === '/review' && !!review;
    if (!repair && !continuing && !checking && req.url !== '/')
      return reject(404);
    if (req.headers['content-type'] !== 'application/json') return reject(415);
    let prompt = '';
    let check: ReviewRequest | undefined;
    let hooks = false;
    let jsx = false;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const data of req) {
        body += data;
        if (
          body.length >
          (continuing ? 48000 : repair ? 40000 : checking ? 16000 : 4096)
        )
          return reject(413);
      }
      if (checking) check = reviewRequest.parse(JSON.parse(body));
      else if (continuing) {
        prompt = followUpPrompt(followUpRequest.parse(JSON.parse(body)));
        hooks = jsx = true;
      } else if (repair) {
        const parsed = repairRequest.parse(JSON.parse(body));
        const goal = [parsed.prompt, ...(parsed.followUps ?? [])].join(
          '\nFollow-up: '
        );
        prompt = repairPrompt(goal, parsed.source, parsed.diagnostic);
        hooks = jsx = true;
      } else {
        const parsed = request.parse(JSON.parse(body));
        prompt = parsed.prompt;
        hooks = !!parsed.hooks;
        jsx = !!parsed.jsx;
      }
    } catch {
      return reject(400);
    }
    if (busy) return reject(429);
    if (res.destroyed) return;
    busy = true;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(45000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    res.once('close', () => controller.abort());
    if (check && review) {
      try {
        const result = validatedReview(check, await review(check, signal));
        if (!res.destroyed) {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(JSON.stringify(result));
        }
      } catch {
        if (!res.destroyed) reject(timeout.aborted ? 504 : 502);
      } finally {
        busy = false;
        controller.abort();
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    });
    res.flushHeaders();
    function send(data: LiveEvent) {
      if (!res.destroyed) res.write(JSON.stringify(data) + '\n');
    }
    try {
      const events = await generate(prompt, signal, hooks, jsx);
      await compileEvents(events, send, jsx);
    } catch (error) {
      send({
        type: 'error',
        message: timeout.aborted
          ? 'Generation timed out. Try a shorter prompt.'
          : safeError(error),
      });
    } finally {
      busy = false;
      controller.abort();
      res.end();
    }
  };
}
