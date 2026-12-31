import { expect, it, vi } from 'vitest';
import { expectAnswerUi, recordAnswerUi } from './testing.js';

it('records only assistant strings, in order, without implicit replay calls', async () => {
  const ask = vi.fn(async (text: string) => text.toUpperCase());
  const turns = await recordAnswerUi(['first', 'next'], ask);
  expect(turns).toEqual([
    { question: 'first', answer: 'FIRST' },
    { question: 'next', answer: 'NEXT' },
  ]);
  const test = expectAnswerUi(turns);
  expect(() => test.toSay('FIRST')).toThrow('Call ask');
  expect(() => test.ask('wrong')).toThrow('turn 1');
  test.ask('first').toSay('FIRST');
  expect(() => test.ask('next')).toThrow('turn 2');
  expect(() => test.run()).toThrow('Incomplete');
  expect(ask).toHaveBeenCalledTimes(2);
});
it('rejects a raw question before invoking the adapter', async () => {
  const ask = vi.fn(() => 'reply');
  // @ts-expect-error JavaScript callers can supply a message object.
  await expect(recordAnswerUi([{ text: 'one' }], ask)).rejects.toThrow(
    'question text'
  );
  expect(ask).not.toHaveBeenCalled();
});

it('never serializes a framework response with metadata', async () => {
  await expect(
    // @ts-expect-error Consumers without TS can pass a full model response.
    recordAnswerUi(['one'], () => ({ text: 'reply', metadata: {} }))
  ).rejects.toThrow('assistant text');
});
