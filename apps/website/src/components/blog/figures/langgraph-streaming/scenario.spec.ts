// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ChatRow } from '../ChatRows';
import { replayLangGraph, settle } from '../testing/replay-langgraph';
import capture from './capture.json';
import { streamingScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const post = readFileSync(
  join(repo, 'apps/website/content/blog/2026-05-17-build-a-streaming-chat-ui-in-angular-with-langgraph.mdx'),
  'utf8',
);

type Session = Awaited<ReturnType<typeof replayLangGraph>>['session'];
const rows = (session: Session): ChatRow[] =>
  session.getSnapshot().messages.map((message) => ({ role: message.role as ChatRow['role'], text: String(message.content) }));

/** How the figure prints a recorded event. */
function printed(event: (typeof capture.events)[number]): { event: string; detail: string } {
  const data = 'data' in event ? (event.data as Record<string, unknown>) : {};
  if (event.type === 'messages') {
    const [chunk] = (event as { messages: { content: string; chunk_position: string | null }[] }).messages;
    return { event: event.type, detail: chunk.chunk_position === 'last' ? '"" (last chunk)' : JSON.stringify(chunk.content) };
  }
  if (event.type === 'metadata') return { event: event.type, detail: data['run_id'] ? 'the run’s ID' : '' };
  if (event.type === 'updates') return { event: event.type, detail: `${Object.keys(data).join()} finished` };
  if (event.type === 'end') return { event: event.type, detail: `${data['status']}, then the stream closes` };
  const count = (data['messages'] as unknown[]).length;
  return { event: event.type, detail: count === 1 ? '1 message' : `${count} messages` };
}

describe('LangGraph streaming figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/langgraph'), 60_000);

  it('is what the real session holds after each recorded event', async () => {
    const run = await replayLangGraph([capture.events]);
    const done = run.session.submit(s.question);
    await settle();
    const read = () => ({ status: run.session.getSnapshot().status, rows: rows(run.session) });
    const steps = [{ event: 'submit()', detail: '', ...read() }];
    for (const [index, event] of capture.events.entries()) {
      if (index === capture.events.length - 1) await run.end(0);
      else await run.send(0, index + 1);
      steps.push({ ...printed(event), ...read() });
    }
    expect(steps).toEqual(s.steps);
    expect(await done).toBe(capture.outcome);
    await run.session.dispose();
  });

  it('keeps one ID for the reply from its first chunk to the saved message', () => {
    const streamed = capture.events.flatMap((event) =>
      event.type === 'messages' ? (event as { messages: { id: string }[] }).messages.map(({ id }) => id) : [],
    );
    const saved = capture.events.filter(({ type }) => type === 'values').at(-1) as { data: { messages: { id: string }[] } };
    expect(new Set(streamed)).toEqual(new Set([saved.data.messages.at(-1)?.id]));
  });

  it('a session behind a buffering proxy shows no reply until the stream closes', async () => {
    const passing = await replayLangGraph([capture.events]);
    const buffered = await replayLangGraph([capture.events]);
    const outcomes = [passing.session.submit(s.question), buffered.session.submit(s.question)];
    await settle();
    // metadata and values arrive before the first chunk.
    for (let chunk = 0; chunk <= s.chunks.length; chunk++) {
      await passing.send(0, 2 + chunk);
      const text = s.chunks.slice(0, chunk).join('');
      expect(rows(passing.session).slice(1)).toEqual(text ? [{ role: 'assistant', text }] : []);
      expect(rows(buffered.session).slice(1)).toEqual([]);
      expect(buffered.session.getSnapshot().status).toBe('running');
    }
    await passing.end(0);
    await buffered.end(0);
    expect(await Promise.all(outcomes)).toEqual(['success', 'success']);
    expect(rows(buffered.session)).toEqual(rows(passing.session));
    expect(s.proxy.sent).toHaveLength(s.chunks.length + 2);
  });

  it('matches the post', () => {
    for (const text of [
      '<LangGraphStreamFigure />',
      '<BufferedProxyFigure />',
      s.question,
      s.receiving,
      `**Threadplane ${s.threadplaneVersion}**`,
    ])
      expect(post).toContain(text);
  });
});
