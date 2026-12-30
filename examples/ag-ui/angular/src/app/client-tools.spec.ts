import { describe, it, expect } from 'vitest';
import { createSession } from '@threadplane/ag-ui';
import { type } from '@threadplane/core';
import { withRunState, type ItineraryState } from './client-tools';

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
      () => ({ gen_ui_mode: mode }),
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
    const wrapped = withRunState(() => session, () => knobs);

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
    const wrapped = withRunState(() => session, () => ({ model: 'gpt-6.1-terra' }));

    await wrapped.submit({ message: 'hi', state: { model: 'other', gen_ui_mode: 'a2ui' } });

    expect(states).toEqual([{ model: 'gpt-6.1-terra', gen_ui_mode: 'a2ui' }]);
    await session.dispose();
  });
});
