import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { expectAnswerUi, recordAnswerUi } from './testing.js';

const spawnSync = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ spawnSync }));

it('submits the same closed checks as the Python replay adapter', () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        '../../../../fixtures/generative-ui/answer-ui-test-trajectory.json',
        import.meta.url
      ),
      'utf8'
    )
  );
  const turns = fixture.map(({ answer }: { answer: string }, i: number) => ({
    question: String(i),
    answer,
  }));
  const report = { turns: 2, edits: 2 };
  spawnSync.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(report) });
  const result = expectAnswerUi(turns)
    .ask('0')
    .expectControlValue('Laps', 2)
    .withControl('Laps')
    .changeTo(4)
    .expectOutputToChange()
    .expectDuration('Time', 240)
    .followUp('1')
    .expectControlStatePreserved()
    .expectControlStatePreserved(['Laps', 'Pace'])
    .expectControlRangePreserved('Laps')
    .expectControlRangePreserved('Pace')
    .expectControlValue('Pace', 'Easy')
    .expectNewControlDefault('Warmup', [false, true])
    .expectNewControlDefault('Warmup', false)
    .expectDuration('Time', 240)
    .withControl('Warmup')
    .changeTo(true)
    .expectOutputToChange()
    .expectDuration('Time', 255)
    .expectMetric('Time', '4 min 15 sec')
    .run();
  expect(result).toEqual(report);
  expect(spawnSync).toHaveBeenCalledTimes(1);
  const [cli, args, options] = spawnSync.mock.calls[0];
  expect([cli, args]).toEqual(['answer-ui', ['test-trajectory', '-']]);
  expect(JSON.parse(options.input)).toEqual(fixture);
});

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
