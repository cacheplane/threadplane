import { describe, it, expect } from 'vitest';
import { createSession } from '@threadplane/ag-ui';
import { type } from '@threadplane/core';
import { withPresentationMode, withRunState, type ItineraryState } from './client-tools';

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
  it('overrides the previous mode without sending controls or losing commands', async () => {
    const requests: unknown[] = [];
    let mode = 'answer-ui';
    const send = withPresentationMode(() => ({ gen_ui_mode: mode }), async (_, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return new Response();
    });
    const state = { gen_ui_mode: 'a2ui' };
    const command = { resume: { ok: true } };
    const request = { method: 'POST', body: JSON.stringify({ state, forwardedProps: { command } }) };
    await send('/agent', request);
    mode = 'markdown';
    await send('/agent', request);
    expect(requests).toEqual(['answer-ui', 'markdown'].map(gen_ui_mode => ({
      state, forwardedProps: { command, gen_ui_mode },
    })));
  });
});

describe('withRunState', () => {
  it('sends the knobs as they are when each request is sent', async () => {
    const { session, states } = capturingSession();
    let knobs: ItineraryState = { model: 'gpt-6.1-terra', reasoning_effort: null, gen_ui_mode: 'a2ui' };
    const wrapped = withRunState(session, () => knobs);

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
    const wrapped = withRunState(session, () => ({ model: 'gpt-6.1-terra' }));

    await wrapped.submit({ message: 'hi', state: { model: 'other', gen_ui_mode: 'a2ui' } });

    expect(states).toEqual([{ model: 'gpt-6.1-terra', gen_ui_mode: 'a2ui' }]);
    await session.dispose();
  });
});
