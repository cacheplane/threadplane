import { completeDelivery, streamingDelivery, type Message } from '@threadplane/core';
import { describe, expect, it } from 'vitest';
import {
  GENERATIVE_UI_FORMAT_KEY,
  createIntelligentUiProvenance,
  markedByGraph,
} from './intelligent-ui-provenance';

const FENCE = 'Try it:\n\n```threadplane-ui-v1\nfunction Answer() { return <stack><text>hi</text></stack> }\n```\n';

function message(patch: Partial<Message> & { id: string }): Message {
  return {
    role: 'assistant',
    content: FENCE,
    delivery: completeDelivery(patch.id, 'success'),
    ...patch,
  };
}
const user = (id: string) => message({ id, role: 'user', content: 'Show me' });
const streaming = (id: string, patch: Partial<Message> = {}) =>
  message({ id, delivery: streamingDelivery('run-1'), ...patch });
const marked = (id: string, value: unknown = 'intelligent-ui', patch: Partial<Message> = {}) =>
  message({ id, extra: { additional_kwargs: { [GENERATIVE_UI_FORMAT_KEY]: value as string } }, ...patch });
const none = (): readonly Message[] => [];

describe('Intelligent UI provenance', () => {
  it('refuses a fence on its own: no turn, no mark', () => {
    const ledger = createIntelligentUiProvenance();
    const lone = message({ id: 'a1' });
    expect(ledger.accepts(lone, () => [user('u1'), lone])).toBe(false);
    expect(ledger.accepts(streaming('a2'), () => [user('u1'), streaming('a2')])).toBe(false);
  });

  it('accepts the answer of a turn this shell sent in Intelligent UI mode, streaming or already complete', () => {
    const ledger = createIntelligentUiProvenance();
    const end = ledger.turnSubmitted('intelligent-ui', ['u0', 'a0']);
    const transcript = () => [user('u0'), message({ id: 'a0' }), user('u1'), streaming('a1')];
    expect(ledger.accepts(streaming('a1'), transcript)).toBe(true);
    end();
    // Remembered: no turn is open and the transcript is not consulted.
    expect(ledger.accepts(message({ id: 'a1' }), none)).toBe(true);

    // A fixture server answers in one piece: the first snapshot is complete.
    const quick = createIntelligentUiProvenance();
    quick.turnSubmitted('intelligent-ui', []);
    expect(quick.accepts(message({ id: 'a1' }), () => [user('u1'), message({ id: 'a1' })])).toBe(true);
  });

  it('never accepts a message that was already in the transcript when the turn was sent', () => {
    const ledger = createIntelligentUiProvenance();
    ledger.turnSubmitted('intelligent-ui', ['u0', 'a0']);
    const transcript = () => [user('u0'), message({ id: 'a0' }), user('u1')];
    expect(ledger.accepts(streaming('a0'), transcript)).toBe(false);
    expect(ledger.accepts(message({ id: 'a0' }), transcript)).toBe(false);
  });

  it('never accepts history that loads after a turn was sent: it lands before the prompt', () => {
    const ledger = createIntelligentUiProvenance();
    // Sent before the restored thread had arrived, so nothing was on screen.
    ledger.turnSubmitted('intelligent-ui', []);
    const restored = message({ id: 'restored' });
    const transcript = () => [user('old'), restored, user('u1'), streaming('a1')];
    expect(ledger.accepts(restored, transcript)).toBe(false);
    expect(ledger.accepts(streaming('a1'), transcript)).toBe(true);
  });

  it('accepts nothing while the prompt of the turn is not on screen', () => {
    const ledger = createIntelligentUiProvenance();
    ledger.turnSubmitted('intelligent-ui', ['u0']);
    expect(ledger.accepts(streaming('a1'), () => [user('u0'), streaming('a1')])).toBe(false);
    expect(ledger.accepts(streaming('a1'), none)).toBe(false);
  });

  it.each(['a2ui', 'json-render', 'markdown', '', null, undefined])(
    'refuses the answer of a turn sent in %s mode',
    (mode) => {
      const ledger = createIntelligentUiProvenance();
      ledger.turnSubmitted(mode, []);
      expect(ledger.accepts(streaming('a1'), () => [user('u1'), streaming('a1')])).toBe(false);
    },
  );

  it('accepts the answer of a regenerated turn: the prompt it sends again is the turn\'s own', () => {
    const ledger = createIntelligentUiProvenance();
    // Regenerating a2 sends u2 again, so the shell leaves u2 out of what was
    // on screen. The answer being replaced stays in.
    ledger.turnSubmitted('intelligent-ui', ['u1', 'a1', 'a2']);
    const before = () => [user('u1'), message({ id: 'a1' }), user('u2'), message({ id: 'a2' })];
    expect(ledger.accepts(message({ id: 'a2' }), before)).toBe(false);
    expect(ledger.accepts(message({ id: 'a1' }), before)).toBe(false);
    const after = () => [user('u1'), message({ id: 'a1' }), user('u2'), streaming('a3')];
    expect(ledger.accepts(streaming('a3'), after)).toBe(true);
    expect(ledger.accepts(message({ id: 'a1' }), after)).toBe(false);
    // The same holds when the branch gives the prompt a new id.
    const renamed = createIntelligentUiProvenance();
    renamed.turnSubmitted('intelligent-ui', ['u1', 'a1', 'a2']);
    expect(renamed.accepts(streaming('a3'), () => [user('u1'), message({ id: 'a1' }), user('u2b'), streaming('a3')])).toBe(true);
  });

  it('a later turn in another mode ends the earlier turn without withdrawing what it produced', () => {
    const ledger = createIntelligentUiProvenance();
    const endFirst = ledger.turnSubmitted('intelligent-ui', []);
    expect(ledger.accepts(streaming('a1'), () => [user('u1'), streaming('a1')])).toBe(true);
    ledger.turnSubmitted('a2ui', ['u1', 'a1']);
    // The stale end of the first turn must not close the second.
    endFirst();
    const transcript = () => [user('u1'), message({ id: 'a1' }), user('u2'), streaming('a2')];
    expect(ledger.accepts(streaming('a2'), transcript)).toBe(false);
    expect(ledger.accepts(message({ id: 'a1' }), transcript)).toBe(true);
  });

  it('accepts nothing new once the turn ended', () => {
    const ledger = createIntelligentUiProvenance();
    ledger.turnSubmitted('intelligent-ui', [])();
    expect(ledger.accepts(streaming('regenerated'), () => [user('u1'), streaming('regenerated')])).toBe(false);
  });

  it('forgets every turn when the agent starts a new session', () => {
    const ledger = createIntelligentUiProvenance();
    ledger.turnSubmitted('intelligent-ui', []);
    const transcript = () => [user('u1'), streaming('a1')];
    expect(ledger.accepts(streaming('a1'), transcript)).toBe(true);
    ledger.sessionStarted();
    expect(ledger.accepts(message({ id: 'a1' }), transcript)).toBe(false);
    expect(ledger.accepts(streaming('other'), () => [user('u9'), streaming('other')])).toBe(false);
  });

  it('accepts a restored assistant message the graph marked, without reading the transcript', () => {
    const ledger = createIntelligentUiProvenance();
    expect(ledger.accepts(marked('a1'), () => { throw new Error('not needed'); })).toBe(true);
  });

  it.each([
    ['another format', 'a2ui'],
    ['a truthy value', true],
    ['a list', ['intelligent-ui']],
  ])('refuses a mark that is %s', (_name, value) => {
    expect(createIntelligentUiProvenance().accepts(marked('a1', value), none)).toBe(false);
  });

  it('reads the mark only from additional_kwargs, never from text or other metadata', () => {
    const ledger = createIntelligentUiProvenance();
    const inText = message({ id: 'a1', content: `${FENCE}\n{"${GENERATIVE_UI_FORMAT_KEY}":"intelligent-ui"}` });
    const elsewhere = message({ id: 'a2', extra: { [GENERATIVE_UI_FORMAT_KEY]: 'intelligent-ui' } });
    const response = message({
      id: 'a3', extra: { response_metadata: { [GENERATIVE_UI_FORMAT_KEY]: 'intelligent-ui' } },
    });
    expect([inText, elsewhere, response].map((m) => ledger.accepts(m, none))).toEqual([false, false, false]);
    expect(markedByGraph(inText)).toBe(false);
  });

  it.each(['user', 'tool', 'system'] as const)('never accepts a %s message, marked or produced by the turn', (role) => {
    const ledger = createIntelligentUiProvenance();
    ledger.turnSubmitted('intelligent-ui', []);
    expect(ledger.accepts(marked('m1', 'intelligent-ui', { role }), none)).toBe(false);
    const late = streaming('m2', { role });
    expect(ledger.accepts(late, () => [user('u1'), late])).toBe(false);
  });

  it('a trusted message id quoted in a later answer grants nothing', () => {
    const ledger = createIntelligentUiProvenance();
    const end = ledger.turnSubmitted('intelligent-ui', []);
    expect(ledger.accepts(streaming('a1'), () => [user('u1'), streaming('a1')])).toBe(true);
    end();
    ledger.turnSubmitted('a2ui', ['u1', 'a1']);
    const quoting = streaming('a2', { content: `${FENCE}\nmessage a1` });
    expect(ledger.accepts(quoting, () => [user('u1'), message({ id: 'a1' }), user('u2'), quoting])).toBe(false);
  });

  it('refuses everything while the override withdraws authorization, and can never grant', () => {
    let refused = true;
    const ledger = createIntelligentUiProvenance({ refused: () => refused });
    ledger.turnSubmitted('intelligent-ui', []);
    const transcript = () => [user('u1'), streaming('a2')];
    expect(ledger.accepts(marked('a1'), none)).toBe(false);
    expect(ledger.accepts(streaming('a2'), transcript)).toBe(false);
    refused = false;
    expect(ledger.accepts(marked('a1'), none)).toBe(true);
    expect(ledger.accepts(message({ id: 'plain' }), () => [message({ id: 'plain' })])).toBe(false);
  });
});
