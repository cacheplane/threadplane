import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  liveSession,
  recordSnapshots,
  startLiveBackend,
  type LiveBackend,
} from './backend';

/**
 * The pinned LangChain version reuses the OpenAI response ID on every
 * chunk. Captured streams from earlier versions that switch to a run ID
 * are covered by src/runtime/response-identity.spec.ts.
 */
let backend: LiveBackend;
const sessions: { dispose(): Promise<void> }[] = [];
const options = {
  python: 'examples/chat/python',
  graph: 'chat',
  fixtures: ['examples/chat/angular/e2e/fixtures/streaming.json'],
};

beforeAll(async () => {
  // This OpenAI-specific fixture must be independent of the developer's model.
  vi.stubEnv('THREADPLANE_CHAT_PROVIDER', 'anthropic');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-not-used');
  vi.stubEnv('ANTHROPIC_BASE_URL', 'http://127.0.0.1:1');
  try {
    backend = await startLiveBackend(options);
  } finally {
    vi.unstubAllEnvs();
  }
});
afterAll(async () => {
  await Promise.allSettled(sessions.map((session) => session.dispose()));
  await backend?.stop();
});

const PROMPT = 'stream a long deterministic answer';
const savedAssistants = (values: unknown) =>
  (
    (values as { messages?: { type: string; id: string; content: unknown }[] })
      .messages ?? []
  ).filter((message) => message.type === 'ai');

describe('OpenAI response identity in the chat graph', () => {
  it('refuses recording before starting another backend', async () => {
    vi.stubEnv('AIMOCK_MODE', 'record');
    try {
      await expect(
        startLiveBackend(options).then((started) => started.stop())
      ).rejects.toThrow(/replay/i);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('sends every chunk under the saved OpenAI response ID', async () => {
    // The premise of the next test, read from the wire with a plain client.
    const threadId = await backend.thread();
    const chunkIds: (string | undefined)[] = [];
    for await (const event of backend.client.runs.stream(
      threadId,
      backend.graph,
      {
        input: { messages: [{ type: 'human', content: PROMPT }] },
        streamMode: ['messages-tuple', 'values'],
      }
    )) {
      if (event.event !== 'messages') continue;
      const [message] = event.data as unknown as [
        { type?: string; id?: string }
      ];
      if (message?.type === 'AIMessageChunk') chunkIds.push(message.id);
    }
    const saved = savedAssistants((await backend.saved(threadId)).values);
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toMatch(/^resp-/);
    expect(saved[0]).toMatchObject({
      response_metadata: { model_provider: 'openai', id: saved[0].id },
    });
    expect(chunkIds.length).toBeGreaterThan(3);
    expect([...new Set(chunkIds)]).toEqual([saved[0].id]);
  });

  it('is one assistant message, under the saved id, in every snapshot', async () => {
    const session = liveSession(backend, { transcriptNodeNames: ['generate'] });
    sessions.push(session);
    const recorded = recordSnapshots(session);
    expect(await session.submit(PROMPT)).toBe('success');
    recorded.release();
    const saved = savedAssistants(
      (await backend.saved(session.threadId as string)).values
    );
    expect(saved).toHaveLength(1);
    const assistants = recorded.snapshots.map((snapshot) =>
      snapshot.messages.filter((message) => message.role === 'assistant')
    );
    // The reply streamed: it was published many times before it was final.
    expect(
      new Set(assistants.map((messages) => messages[0]?.content)).size
    ).toBeGreaterThan(3);
    for (const messages of assistants)
      expect(messages.map((message) => message.id)).toEqual(
        messages.length ? [saved[0].id] : []
      );
    const final = session.getSnapshot();
    expect(
      final.messages.map((message) => [message.role, message.id])
    ).toEqual([
      ['user', final.messages[0].id],
      ['assistant', saved[0].id],
    ]);
    expect(final.messages[1].content.length).toBeGreaterThan(512);
  });
});
