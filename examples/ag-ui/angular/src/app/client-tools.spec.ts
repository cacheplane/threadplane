import { describe, it, expect } from 'vitest';
import { createSession } from '@threadplane/ag-ui';
import { type } from '@threadplane/core';
import { ItineraryRunState, withRunState, type ItineraryState } from './client-tools';

function palette(read: () => ItineraryState) {
  const state = new ItineraryRunState();
  state.read = read;
  return state;
}

function eventStream(events: readonly unknown[]) {
  return new Response(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
}

/** A session whose requests are captured instead of sent. */
function capturingSession() {
  const states: unknown[] = [];
  const session = createSession({
    url: 'http://itinerary.test/agent',
    stateType: type<ItineraryState>(),
    fetch: async (_input, init) => {
      states.push(JSON.parse(String(init?.body)).state);
      throw new TypeError('offline');
    },
  });
  return { session, states };
}

describe('presentation on a fork', () => {
  it.each(['edit', 'regenerate'])('freezes the palette before dispatch on %s', async kind => {
    let mode = 'markdown';
    const requests: string[] = [];
    const session = withRunState(
      fetch => createSession({
        url: 'http://itinerary.test/agent', fetch, stateType: type<ItineraryState>(),
        state: { gen_ui_mode: 'answer-ui' },
        messages: [
          { id: 'u', role: 'user', content: 'Start a trip' },
          { id: 'a', role: 'assistant', content: 'A day in Rome' },
        ],
      }),
      palette(() => ({ gen_ui_mode: mode })),
      async (_, init) => {
        requests.push(String(init?.body));
        return new Response(null, { status: 422 });
      },
    );
    const result = kind === 'edit' ? session.edit?.('u', 'A weekend') : session.regenerate?.('a');
    mode = 'answer-ui';
    await result;
    expect(requests).toHaveLength(1);
    expect(JSON.parse(requests[0]).forwardedProps.gen_ui_mode).toBe('markdown');
    expect(requests[0]).not.toContain('threadplane_answer_ui');
    await session.dispose();
  });
});

describe('withRunState', () => {
  it('sends the knobs as they are when each request is sent', async () => {
    const { session, states } = capturingSession();
    let knobs: ItineraryState = { model: 'gpt-6.1-terra', reasoning_effort: null, gen_ui_mode: 'a2ui' };
    const wrapped = withRunState(() => session, palette(() => knobs));

    await wrapped.submit('plan a day in Paris');
    knobs = { model: 'gpt-6-luna', reasoning_effort: 'high', gen_ui_mode: 'json-render' };
    await wrapped.submit({ message: 'and another' });

    expect(states).toEqual([
      { model: 'gpt-6.1-terra', reasoning_effort: null, gen_ui_mode: 'a2ui' },
      { model: 'gpt-6-luna', reasoning_effort: 'high', gen_ui_mode: 'json-render' },
    ]);
    await session.dispose();
  });

  it('lets the knobs win over a state patch the caller supplied', async () => {
    const { session, states } = capturingSession();
    const wrapped = withRunState(() => session, palette(() => ({ model: 'gpt-6.1-terra' })));

    await wrapped.submit({ message: 'hi', state: { model: 'other', gen_ui_mode: 'a2ui' } });

    expect(states).toEqual([{ model: 'gpt-6.1-terra', gen_ui_mode: 'a2ui' }]);
    await session.dispose();
  });
});

describe('Answer UI authorization', () => {
  const reply = '```answer-ui-v1\nfunction Answer() { return <text>Rome</text> }\n```';

  it('does not execute snapshot-only replies or code substituted under an approved ID', async () => {
    const state = palette(() => ({ gen_ui_mode: 'answer-ui' }));
    const session = withRunState(
      fetch => createSession({ url: 'http://itinerary.test/agent', fetch, stateType: type<ItineraryState>() }),
      state,
      async (_, init) => {
        const { messages, threadId, runId } = JSON.parse(String(init?.body));
        const events = [
          { type: 'RUN_STARTED', threadId, runId },
          { type: 'TEXT_MESSAGE_START', messageId: 'streamed', role: 'assistant' },
          { type: 'TEXT_MESSAGE_CONTENT', messageId: 'streamed', delta: reply },
          { type: 'TEXT_MESSAGE_END', messageId: 'streamed' },
          { type: 'MESSAGES_SNAPSHOT', messages: [
            ...messages,
            { role: 'assistant', id: 'streamed', content: reply.replace('Rome', 'Paris') },
            { role: 'assistant', id: 'history', content: reply },
          ] },
          { type: 'RUN_FINISHED', threadId, runId },
        ];
        return eventStream(events);
      },
    );
    expect(await session.submit('Visit Rome')).toBe('success');
    const messages = session.getSnapshot().messages;
    expect(messages.slice(1).map(m => m.id)).toEqual(['streamed', 'history']);
    expect(messages.filter(state.answers.accepts)).toEqual([]);
    await session.dispose();
  });

  it('accepts only the assistant text streamed for an opted-in turn of this session', async () => {
    let mode = 'a2ui';
    const state = palette(() => ({ gen_ui_mode: mode }));
    const requests: string[] = [];
    const connect = () => withRunState(
      fetch => createSession({
        url: 'http://itinerary.test/agent', fetch, stateType: type<ItineraryState>(),
        messages: [{ id: 'old', role: 'assistant', content: reply }],
      }),
      state,
      async (_, init) => {
        const body = JSON.parse(String(init?.body));
        requests.push(body.forwardedProps.gen_ui_mode);
        expect(String(init?.body)).not.toContain('threadplane_answer_ui');
        const { threadId, runId } = body;
        const messageId = 'a' + requests.length;
        const events = [
          { type: 'RUN_STARTED', threadId, runId },
          { type: 'TEXT_MESSAGE_START', role: 'assistant', messageId },
          { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: reply.slice(0, 9) },
          { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: reply.slice(9) },
          { type: 'TEXT_MESSAGE_END', messageId },
          { type: 'RUN_FINISHED', threadId, runId },
        ];
        return eventStream(events);
      },
    );
    const session = connect();
    const accepted = () => session.getSnapshot().messages.filter(state.answers.accepts).map(m => m.id);
    expect(state.answers.options).toMatchObject({ syncControls: false });
    expect(accepted()).toEqual([]);
    await session.submit('A2UI');
    mode = 'answer-ui';
    expect(accepted()).toEqual([]);
    const sending = session.submit(reply);
    mode = 'markdown';
    expect(await sending).toBe('success');
    expect(accepted()).toEqual(['a2']);
    const answer = session.getSnapshot().messages.at(-1);
    if (!answer) throw Error('Expected a reply');
    expect(state.answers.accepts({ ...answer, content: 'replacement' })).toBe(false);
    await session.submit('Quote code');
    expect(accepted()).toEqual(['a2']);
    mode = 'answer-ui';
    expect(await session.regenerate?.('a3')).toBe('success');
    expect(accepted()).toEqual(['a2', 'a4']);
    const lastPrompt = session.getSnapshot().messages.at(-2);
    if (!lastPrompt) throw Error('Expected a prompt');
    mode = 'markdown';
    expect(await session.edit?.(lastPrompt.id, 'New text')).toBe('success');
    expect(accepted()).toEqual(['a2']);
    expect(requests).toEqual(['a2ui', 'answer-ui', 'markdown', 'answer-ui', 'markdown']);
    await session.dispose();
    const fresh = connect();
    expect(state.answers.accepts(answer)).toBe(false);
    await fresh.dispose();
  });
});
