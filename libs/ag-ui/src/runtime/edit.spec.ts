import { describe, expect, it } from 'vitest';
import { createSession } from './create-session';
import { bindingFixture } from './testing/binding-fixture';

type Fixture = ReturnType<typeof bindingFixture>;
type Exchange = Awaited<ReturnType<Fixture['started']>>;

function answer(exchange: Exchange, messageId: string, text: string) {
  exchange.emit({ type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' });
  exchange.emit({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta: text });
  exchange.emit({ type: 'TEXT_MESSAGE_END', messageId });
}
function finish(exchange: Exchange) {
  exchange.emit({
    type: 'RUN_FINISHED',
    threadId: exchange.body.threadId,
    runId: exchange.body.runId,
  });
}
/** Calls edit, failing the test instead of passing when the session has none. */
function editOf<T>(
  session: { edit?(id: string, content: string): Promise<T> },
  id: string,
  content: string
): Promise<T> {
  if (!session.edit) throw new Error('The session has no edit.');
  return session.edit(id, content);
}
const contents = (fixture: Fixture) =>
  fixture.session.getSnapshot().messages.map((message) => message.content);

/** Two settled turns over a loaded thread: u1/a1 then Paris. */
async function turns(fixture: Fixture) {
  const session = fixture.session;
  const second = session.submit('Plan Paris');
  const two = await fixture.started();
  answer(two, 'paris', 'Paris plan');
  finish(two);
  await expect(second).resolves.toBe('success');
  const userId = two.body.messages.at(-1)?.id as string;
  return { session, two, userId };
}
const loaded = [
  { id: 'u1', role: 'user', content: 'Plan Rome' },
  { id: 'a1', role: 'assistant', content: 'Rome plan' },
] as const;

describe('edit', () => {
  it('resends the history before the message with a new user message', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const { session, userId } = await turns(fixture);
      const edited = editOf(session, userId, 'Plan Lisbon');
      const three = await fixture.started(1);
      const sent = three.body.messages;
      expect(sent).toHaveLength(3);
      expect(sent.slice(0, 2)).toEqual([
        { id: 'u1', role: 'user', content: 'Plan Rome' },
        { id: 'a1', role: 'assistant', content: 'Rome plan' },
      ]);
      expect(sent[2]).toMatchObject({ role: 'user', content: 'Plan Lisbon' });
      expect(sent[2].id).not.toBe(userId);
      expect(three.body.runId).not.toBe(three.body.threadId);
      expect(session.getSnapshot().status).toBe('running');
      expect(contents(fixture)).toEqual([
        'Plan Rome',
        'Rome plan',
        'Plan Lisbon',
      ]);

      answer(three, 'lisbon', 'Lisbon plan');
      finish(three);
      await expect(edited).resolves.toBe('success');
      expect(contents(fixture)).toEqual([
        'Plan Rome',
        'Rome plan',
        'Plan Lisbon',
        'Lisbon plan',
      ]);
    } finally {
      await fixture.cleanup();
    }
  });

  it('editing the first message sends only the new message', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const edited = editOf(fixture.session, 'u1', 'Plan Oslo');
      const exchange = await fixture.started();
      expect(exchange.body.messages).toHaveLength(1);
      expect(exchange.body.messages[0]).toMatchObject({
        role: 'user',
        content: 'Plan Oslo',
      });
      finish(exchange);
      await expect(edited).resolves.toBe('success');
    } finally {
      await fixture.cleanup();
    }
  });

  it('has no versions or selectVersion', () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    expect('versions' in fixture.session.getSnapshot()).toBe(false);
    expect('selectVersion' in fixture.session).toBe(false);
    return fixture.cleanup();
  });

  it('rejects an unknown id, an assistant id, and blank text, sending nothing', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const before = fixture.session.getSnapshot();
      await expect(editOf(fixture.session, 'missing', 'x')).rejects.toThrow(
        'Edit needs the id of a user message.'
      );
      await expect(editOf(fixture.session, 'a1', 'x')).rejects.toThrow(
        'Edit needs the id of a user message.'
      );
      await expect(editOf(fixture.session, 'u1', '  ')).rejects.toThrow(
        'Edit needs text to send.'
      );
      expect(fixture.exchanges).toHaveLength(0);
      expect(fixture.session.getSnapshot()).toBe(before);
    } finally {
      await fixture.cleanup();
    }
  });

  it('rejects a user record that belongs to a subagent', async () => {
    const fixture = bindingFixture({
      messages: [
        ...loaded,
        {
          id: 'child-user',
          role: 'user',
          content: 'Child task',
          subagentRunId: 'child-run',
        },
      ] as never,
    });
    try {
      await expect(
        editOf(fixture.session, 'child-user', 'x')
      ).rejects.toThrow('Edit needs the id of a user message.');
      expect(fixture.exchanges).toHaveLength(0);
    } finally {
      await fixture.cleanup();
    }
  });

  it('rejects while a response is running and leaves that run alone', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const running = fixture.session.submit('Again');
      const exchange = await fixture.started();
      await expect(editOf(fixture.session, 'u1', 'x')).rejects.toThrow(
        'Cannot edit while a response is running.'
      );
      expect(fixture.exchanges).toHaveLength(1);
      finish(exchange);
      await expect(running).resolves.toBe('success');
    } finally {
      await fixture.cleanup();
    }
  });

  it('rejects while a decision is waiting', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const paused = fixture.session.submit('Book it');
      const exchange = await fixture.started();
      exchange.emit({
        type: 'RUN_FINISHED',
        threadId: exchange.body.threadId,
        runId: exchange.body.runId,
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'approval', reason: 'Approve' }],
        },
      });
      await expect(paused).resolves.toBe('paused');
      await expect(editOf(fixture.session, 'u1', 'x')).rejects.toThrow(
        'Cannot edit while a decision is waiting.'
      );
      expect(fixture.exchanges).toHaveLength(1);
    } finally {
      await fixture.cleanup();
    }
  });

  it('rejects after disposal', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    await fixture.session.dispose();
    await expect(editOf(fixture.session, 'u1', 'x')).rejects.toThrow(
      'The session is disposed.'
    );
    expect(fixture.exchanges).toHaveLength(0);
    await fixture.cleanup();
  });

  it('lets retry send a failed edit again, once, with the edited history', async () => {
    const fixture = bindingFixture({ messages: [...loaded] });
    try {
      const { session, userId } = await turns(fixture);
      const edited = editOf(session, userId, 'Plan Lisbon');
      const three = await fixture.started(1);
      three.emit({ type: 'RUN_ERROR', message: 'Model overloaded' });
      await expect(edited).resolves.toBe('error');
      expect(session.getSnapshot().error?.recovery).toBe('retry');
      const retried = session.retry?.();
      const four = await fixture.started(2);
      expect(four.body.messages).toEqual(three.body.messages);
      expect(
        four.body.messages.filter((message) => message.role === 'user')
      ).toHaveLength(2);
      finish(four);
      await expect(retried).resolves.toBe('success');
      expect(fixture.exchanges).toHaveLength(3);
    } finally {
      await fixture.cleanup();
    }
  });

  it('is present on the client-tool session', () => {
    const owner = createSession(
      { threadId: 't', url: 'https://native-fixture.invalid/run' },
      { f: { description: 'f', handler: () => 'ok' } }
    );
    expect(typeof owner.edit).toBe('function');
  });
});
