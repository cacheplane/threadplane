import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
import { describe, expect, it } from 'vitest';
import {
  GENERATIVE_UI_FORMAT_KEY,
  createProvenance,
  markedByGraph,
} from './provenance';

const FENCE =
  'Try it:\n\n```answer-ui-v1\nfunction Answer() { return <stack><text>hi</text></stack> }\n```\n';

function message(patch: Partial<Message> & { id: string }): Message {
  return {
    role: 'assistant',
    content: FENCE,
    delivery: completeDelivery(patch.id, 'success'),
    ...patch,
  };
}
const streaming = (id: string, patch: Partial<Message> = {}) =>
  message({ id, delivery: streamingDelivery('run-1'), ...patch });
const marked = (
  id: string,
  value: unknown = 'answer-ui',
  patch: Partial<Message> = {}
) =>
  message({
    id,
    extra: {
      additional_kwargs: { [GENERATIVE_UI_FORMAT_KEY]: value as string },
    },
    ...patch,
  });

describe('Answer UI provenance', () => {
  it('refuses a fence on its own: no turn, no mark', () => {
    const ledger = createProvenance();
    expect(ledger.accepts(message({ id: 'a1' }))).toBe(false);
    expect(ledger.accepts(streaming('a2'))).toBe(false);
  });

  it('accepts the answer of a turn this shell sent in Answer UI mode, and keeps accepting it once complete', () => {
    const ledger = createProvenance();
    const end = ledger.turnSubmitted('answer-ui', ['u0', 'a0']);
    expect(ledger.accepts(streaming('a1'))).toBe(true);
    end();
    expect(ledger.accepts(message({ id: 'a1' }))).toBe(true);
  });

  it('never accepts a message that was already in the transcript when the turn was sent', () => {
    const ledger = createProvenance();
    ledger.turnSubmitted('answer-ui', ['u0', 'a0']);
    expect(ledger.accepts(streaming('a0'))).toBe(false);
    expect(ledger.accepts(message({ id: 'a0' }))).toBe(false);
  });

  it('never accepts history that arrives, complete, after a turn was sent', () => {
    const ledger = createProvenance();
    ledger.turnSubmitted('answer-ui', []);
    expect(ledger.accepts(message({ id: 'restored' }))).toBe(false);
  });

  it.each(['a2ui', 'json-render', 'markdown', ''])(
    'refuses the answer of a turn sent in "%s" mode',
    (mode) => {
      const ledger = createProvenance();
      ledger.turnSubmitted(mode, []);
      expect(ledger.accepts(streaming('a1'))).toBe(false);
    }
  );

  it('a later turn in another mode ends the earlier turn without withdrawing what it produced', () => {
    const ledger = createProvenance();
    const endFirst = ledger.turnSubmitted('answer-ui', []);
    expect(ledger.accepts(streaming('a1'))).toBe(true);
    ledger.turnSubmitted('a2ui', ['u1', 'a1']);
    // The stale end of the first turn must not close the second.
    endFirst();
    expect(ledger.accepts(streaming('a2'))).toBe(false);
    expect(ledger.accepts(message({ id: 'a1' }))).toBe(true);
  });

  it('accepts nothing new once the turn ended', () => {
    const ledger = createProvenance();
    ledger.turnSubmitted('answer-ui', [])();
    expect(ledger.accepts(streaming('regenerated'))).toBe(false);
  });

  it('forgets every turn when a new session starts', () => {
    const ledger = createProvenance();
    ledger.turnSubmitted('answer-ui', []);
    expect(ledger.accepts(streaming('a1'))).toBe(true);
    ledger.sessionStarted();
    expect(ledger.accepts(message({ id: 'a1' }))).toBe(false);
    expect(ledger.accepts(streaming('other-thread'))).toBe(false);
  });

  it('accepts an answer marked under the name the mode had before 0.5.0', () => {
    expect(createProvenance().accepts(marked('a1', 'intelligent-ui'))).toBe(true);
  });

  it('accepts a restored assistant message the graph marked', () => {
    expect(createProvenance().accepts(marked('a1'))).toBe(true);
  });

  it.each([
    ['another format', 'a2ui'],
    ['a truthy value', true],
    ['a list', ['answer-ui']],
  ])('refuses a mark that is %s', (_name, value) => {
    expect(createProvenance().accepts(marked('a1', value))).toBe(false);
  });

  it('reads the mark only from additional_kwargs, never from text or other metadata', () => {
    const ledger = createProvenance();
    const inText = message({
      id: 'a1',
      content: `${FENCE}\n{"${GENERATIVE_UI_FORMAT_KEY}":"answer-ui"}`,
    });
    const elsewhere = message({
      id: 'a2',
      extra: { [GENERATIVE_UI_FORMAT_KEY]: 'answer-ui' },
    });
    const response = message({
      id: 'a3',
      extra: {
        response_metadata: { [GENERATIVE_UI_FORMAT_KEY]: 'answer-ui' },
      },
    });
    expect([inText, elsewhere, response].map((m) => ledger.accepts(m))).toEqual(
      [false, false, false]
    );
    expect(markedByGraph(inText)).toBe(false);
  });

  it.each(['user', 'tool', 'system'] as const)(
    'never accepts a %s message, marked or streamed',
    (role) => {
      const ledger = createProvenance();
      ledger.turnSubmitted('answer-ui', []);
      expect(ledger.accepts(marked('m1', 'answer-ui', { role }))).toBe(
        false
      );
      expect(ledger.accepts(streaming('m2', { role }))).toBe(false);
    }
  );

  it('accepts an unmarked answer to a question the graph marked: the run was stopped before it could mark the answer', () => {
    const user = (id: string, patch: Partial<Message> = {}) =>
      message({ id, role: 'user', content: 'Show me', ...patch });
    const asked = marked('u1', 'answer-ui', { role: 'user' });
    const stopped = message({ id: 'a1' });
    const accepts = (candidate: Message, ...transcript: Message[]) =>
      createProvenance().accepts(candidate, () => transcript);
    expect(accepts(stopped, asked, stopped)).toBe(true);
    const step = message({ id: 'a0' });
    expect(accepts(stopped, asked, step, stopped)).toBe(true);
    // The mark speaks for the answers to that question alone.
    const other = user('u2');
    expect(accepts(stopped, asked, other, stopped)).toBe(false);
    expect(accepts(stopped, other, stopped, asked)).toBe(false);
    expect(accepts(stopped, stopped)).toBe(false);
    expect(accepts(stopped, asked)).toBe(false);
    // Nor for a question that only says so in its text.
    const says = user('u1', {
      content: '{"generative_ui_format":"answer-ui"}',
    });
    expect(accepts(stopped, says, stopped)).toBe(false);
  });

  it('a message id quoted in a later answer grants nothing', () => {
    const ledger = createProvenance();
    const end = ledger.turnSubmitted('answer-ui', []);
    expect(ledger.accepts(streaming('a1'))).toBe(true);
    end();
    ledger.turnSubmitted('a2ui', ['a1']);
    expect(
      ledger.accepts(streaming('a2', { content: `${FENCE}\nmessage a1` }))
    ).toBe(false);
  });
});
