// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AbstractAgent, verifyEvents, type BaseEvent, type RunAgentInput } from '@ag-ui/client';
import { Observable, from, lastValueFrom, toArray } from 'rxjs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { EXTENSION_V0_2_0, devtoolsScenario as s, type Endpoint } from './scenario';

// A website spec may not import a lazy-loaded library statically.
const { createSession } = await import('@threadplane/ag-ui');

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-11-05-debugging-angular-agent-ui-ag-ui-devtools.mdx');

type Handler = (req: object, res: object) => Promise<void>;

/** Compiles one of the post's Express handlers exactly as written. */
function handler(source: string): Handler {
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let registered: Handler | undefined;
  const app = { post: (_path: string, fn: Handler) => (registered = fn) };
  const runtime = {
    async *stream() {
      for (const chunk of s.chunks) yield chunk;
      throw new Error(s.failure);
    },
  };
  const toAguiEvents = (chunk: object) => [chunk];
  const quiet = { error: () => undefined };
  new Function('app', 'runtime', 'toAguiEvents', 'console', js)(app, runtime, toAguiEvents, quiet);
  if (!registered) throw new Error('the handler did not register');
  return registered;
}

const handlers = [...post.matchAll(/```ts\n([\s\S]*?)\n```/g)]
  .map((match) => match[1])
  .filter((source) => source.startsWith("app.post('/agent'"));

/** Runs a handler and parses what it wrote as server-sent events. */
async function wire(endpoint: Endpoint) {
  const writes: string[] = [];
  let ended = false;
  const res = { setHeader: () => undefined, write: (chunk: string) => writes.push(chunk), end: () => (ended = true) };
  await handler(handlers[endpoint === 'before' ? 0 : 1])({ body: { threadId: s.threadId, runId: s.runId } }, res);
  expect(ended).toBe(true);
  return writes.map((chunk) => JSON.parse(chunk.replace(/^data: /, '').trim()) as { type: string; [key: string]: unknown });
}

class ReplayAgent extends AbstractAgent {
  constructor(private readonly events: object[]) {
    super();
  }
  run(input: RunAgentInput): ReturnType<AbstractAgent['run']> {
    return new Observable<BaseEvent>((subscriber) => {
      for (const event of this.events) {
        const ids = 'threadId' in event ? { threadId: input.threadId, runId: input.runId } : {};
        subscriber.next({ ...event, ...ids } as BaseEvent);
      }
      subscriber.complete();
    }) as unknown as ReturnType<AbstractAgent['run']>;
  }
}

describe('DevTools post: the figure', () => {
  it('runs the post’s two handlers', () => {
    expect(handlers).toHaveLength(2);
  });

  it('records which extension commit the issue wording came from', () => {
    expect(EXTENSION_V0_2_0).toMatch(/^[0-9a-f]{40}$/);
  });

  it.each(['before', 'after'] as const)('shows what the %s endpoint writes', async (endpoint) => {
    const events = await wire(endpoint);
    expect(events.map((event) => event.type)).toEqual(s.wire[endpoint]);
    if (endpoint === 'after') expect(events.at(-1)).toEqual({ type: 'RUN_ERROR', message: s.chat.after.message });
    // The thrown error's own message never reaches the client.
    expect(JSON.stringify(events)).not.toContain(s.failure);
  });

  // The issue codes and messages were copied by hand from the extension's
  // validator at its v0.2.0 tag, commit EXTENSION_V0_2_0 in scenario.ts. This
  // test checks the condition each one names, not the extension's source.
  it.each(['before', 'after'] as const)('names the conditions behind each panel issue (%s)', async (endpoint) => {
    const events = await wire(endpoint);
    const terminated = events.some((event) => event.type === 'RUN_FINISHED' || event.type === 'RUN_ERROR');
    const open = new Set<string>();
    for (const event of events) {
      if (event.type === 'TOOL_CALL_START') open.add(event['toolCallId'] as string);
      if (event.type === 'TOOL_CALL_END') open.delete(event['toolCallId'] as string);
    }
    const expected = [
      ...(terminated ? [] : ['run-never-terminated']),
      ...[...open].map(() => 'unclosed-tool-call'),
    ];
    expect(s.panel[endpoint].issues.map((issue) => issue.code)).toEqual(expected);
    for (const id of open) expect(s.panel.before.issues[1].message).toContain(`"${id}"`);
    expect(s.panel[endpoint].outcome).toBe(terminated ? 'error' : 'aborted');
    expect(s.outcomeLabel[endpoint]).toBe(`Run outcome: ${s.panel[endpoint].outcome}`);
  });

  it.each(['before', 'after'] as const)('checks what verifyEvents() says (%s)', async (endpoint) => {
    const events = await wire(endpoint);
    const verified = await lastValueFrom(from(events as unknown as BaseEvent[]).pipe(verifyEvents(false), toArray()));
    expect(s.verify[endpoint]).toBe(`Accepts all ${verified.length} events`);
    expect(verified).toHaveLength(events.length);
  });

  it.each(['before', 'after'] as const)('shows what Threadplane’s AG-UI session reports (%s)', async (endpoint) => {
    const session = createSession({ agent: new ReplayAgent(await wire(endpoint)) });
    expect(typeof session.retry).toBe('function');
    await session.submit('Find a flight to Portland.');
    const { status, error } = session.getSnapshot();
    expect(status).toBe('error');
    const shown = s.chat[endpoint];
    expect(error?.kind).toBe(shown.kind);
    expect(error?.message).toBe(shown.message);
    expect(error?.detail ?? '').toBe(shown.detail);
    // chat-error offers Retry for a retryable error whose recovery is not 'check'.
    const retry = Boolean(error?.retryable) && error?.recovery !== 'check';
    expect(shown.action).toBe(retry ? 'Retry response' : 'No retry offered');
  });

  it.each(['before', 'after'] as const)('announces a summary that agrees with the figure (%s)', async (endpoint) => {
    const summary = s.summary[endpoint];
    const issues = s.panel[endpoint].issues.length;
    expect(summary).toContain(issues === 0 ? 'no issues' : issues === 2 ? 'two issues' : `${issues} issues`);
    expect(summary).toContain(s.chat[endpoint].action === 'Retry response' ? 'offers Retry response' : 'offers no retry');
    const last = s.wire[endpoint].at(-1);
    expect(summary).toContain(last === 'RUN_ERROR' ? 'ends with RUN_ERROR' : 'stops mid tool call');
    if (endpoint === 'before') expect(last).toBe('TOOL_CALL_ARGS');
  });

  it('uses the chat-error button label as it is', () => {
    expect(read('libs/angular/chat/src/lib/primitives/chat-error/chat-error.component.ts')).toContain(
      `(click)="retry()">${s.chat.after.action}</button>`,
    );
  });
});

describe('DevTools post: claims about Threadplane', () => {
  it('describes the render report, its opt-out and the bundle check as they are', () => {
    const report = read('libs/angular/chat/src/lib/devtools/devtools-render-report.ts');
    expect(report).toContain('__THREADPLANE_DEVTOOLS_DISABLED__');
    expect(read('libs/angular/scripts/verify-devtools-bundle.mjs')).toContain('not the render report');
    expect(read('libs/angular/render/registry/src/views.ts')).toContain('export function withViews(');
  });

  it('drops the scripted runs, the signals report and the old APIs', () => {
    expect(post).not.toMatch(/threadplane:devtools:arm|armNextRuns|submit\(\{ resume|agent\.interrupt\(\)|isLoading/);
    expect(post).not.toContain('passes as generated');
  });
});
