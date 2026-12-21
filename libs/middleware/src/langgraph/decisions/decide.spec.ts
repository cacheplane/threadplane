import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decide } from './decide.js';
import type { DecisionDefinitionLike, DecisionModel, DecisionQuestion } from './types.js';

interface Case {
  name: string;
  definition: { name: string; version?: string; questions: Record<string, DecisionQuestion> };
  input: unknown;
  modelResponse: Awaited<ReturnType<DecisionModel['invoke']>>;
  expectedRecord: Record<string, unknown>;
}

const { cases } = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../../fixtures/decisions/records.json', import.meta.url)),
    'utf8'
  )
) as { cases: Case[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function modelReturning(response: Awaited<ReturnType<DecisionModel['invoke']>>) {
  return { invoke: vi.fn(async () => response) };
}

/** A model that never settles and ignores its signal. */
const hanging: DecisionModel = { invoke: () => new Promise(() => undefined) };

const def = {
  name: 'route',
  version: '3',
  questions: {
    topic: { type: 'choice', ask: 'Topic?', options: { billing: 'Money', bug: 'Broken' } },
    urgent: { type: 'yesNo', ask: 'Urgent?' },
  },
} as const satisfies DecisionDefinitionLike;

const goodResponse = {
  model: 'jev-1.16.0',
  requestId: 'req_1',
  answers: {
    topic: { type: 'choice', choice: 'bug', probabilities: { billing: 0.1, bug: 0.9 } },
    urgent: { type: 'noul', noul: 0.8 },
  },
};

function expectFailedRecord(
  r: Awaited<ReturnType<typeof decide>>,
  reason: 'error' | 'timeout'
) {
  expect(r.outcome).toEqual({ status: 'failed', reason });
  expect(r.answers).toBeUndefined();
  expect(r.record.answers).toEqual({});
  expect(r.record.outcome).toEqual({ status: 'failed', reason });
  expect(r.record.id).toMatch(UUID);
  expect(r.record.site).toBe('run');
  expect(Number.isInteger(r.record.latencyMs)).toBe(true);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('decide', () => {
  it('reads every case in the records fixture', () => {
    expect(cases.length).toBeGreaterThanOrEqual(4);
  });

  it.each(cases.map((c) => [c.name, c] as const))('builds the record for %s', async (_n, c) => {
    const model = modelReturning(c.modelResponse);
    const r = await decide(c.definition, { input: c.input, model });
    const { id, at, latencyMs, ...rest } = r.record;
    expect(rest).toEqual(c.expectedRecord);
    expect(r.record).toMatchObject(c.expectedRecord);
    expect(id).toMatch(UUID);
    expect(new Date(at).toISOString()).toBe(at);
    expect(Number.isInteger(latencyMs)).toBe(true);
    expect(latencyMs).toBeGreaterThanOrEqual(0);
    expect(r.outcome).toEqual({ status: 'acted' });
    expect(r.answers).toEqual(c.expectedRecord['answers']);
  });

  it('passes input as state and compiled questions', async () => {
    const model = modelReturning(goodResponse);
    const input = [{ role: 'user', content: 'hi' }];
    const caller = new AbortController();
    const nodeConfig = { runName: 'decide', tags: ['t'], signal: caller.signal };
    await decide(def, { input, model, config: nodeConfig });
    expect(model.invoke).toHaveBeenCalledTimes(1);
    const [request, config] = model.invoke.mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>
    ];
    expect(request).toEqual({
      state: input,
      questions: {
        topic: { type: 'choice', instructions: 'Topic?', criteria: { billing: 'Money', bug: 'Broken' } },
        urgent: { type: 'noul', instructions: 'Urgent?' },
      },
    });
    expect(config['runName']).toBe('decide');
    expect(config['tags']).toEqual(['t']);
    expect(config['signal']).toBeInstanceOf(AbortSignal);
    expect(config['signal']).not.toBe(caller.signal);
  });

  it('never stores the input', async () => {
    const r = await decide(def, {
      input: [{ role: 'user', content: 'SECRET-INPUT' }],
      model: modelReturning(goodResponse),
      includeQuestions: true,
    });
    expect(JSON.stringify(r.record)).not.toContain('SECRET-INPUT');
  });

  it('records the correlation ids and version when given', async () => {
    const r = await decide(def, {
      input: 1,
      model: modelReturning(goodResponse),
      correlate: { messageId: 'm1', toolCallId: 't1' },
    });
    expect(r.record).toMatchObject({ version: '3', messageId: 'm1', toolCallId: 't1' });
  });

  it('accepts a model factory', async () => {
    const model = modelReturning(goodResponse);
    const r = await decide(def, { input: 1, model: () => model });
    expect(r.outcome).toEqual({ status: 'acted' });
    expect(model.invoke).toHaveBeenCalledTimes(1);
  });

  it('reads inputTokens only from a finite numeric usage', async () => {
    const tokens = async (usage: unknown) =>
      (await decide(def, { input: 1, model: modelReturning({ ...goodResponse, usage }) })).record
        .inputTokens;
    expect(await tokens({ inputTokens: 12 })).toBe(12);
    expect(await tokens({ input_tokens: 7 })).toBe(7);
    expect(await tokens({ input_tokens: 'many' })).toBeUndefined();
    expect(await tokens({ input_tokens: Infinity })).toBeUndefined();
    expect(await tokens(42)).toBeUndefined();
  });

  it('reads inputTokens from usage_metadata, where @langchain/core puts the usage', async () => {
    // @langchain/core's ClassifierResponse names the field `usage_metadata`.
    const response = {
      ...goodResponse,
      usage_metadata: { input_tokens: 120, output_tokens: 0, total_tokens: 120 },
    };
    const r = await decide(def, { input: 1, model: modelReturning(response) });
    expect(r.record.inputTokens).toBe(120);
    const both = { ...response, usage: { input_tokens: 5 } };
    expect((await decide(def, { input: 1, model: modelReturning(both) })).record.inputTokens).toBe(5);
  });

  it('runs resolve with typed answers and records its outcome', async () => {
    const resolve = vi.fn((answers: { topic: { choice: string } }) => ({
      status: 'suggested' as const,
      selected: [answers.topic.choice],
    }));
    const r = await decide(
      { ...def, resolve } as DecisionDefinitionLike<typeof def.questions>,
      { input: 1, model: modelReturning(goodResponse) }
    );
    expect(resolve).toHaveBeenCalledWith({
      topic: { type: 'choice', choice: 'bug', probabilities: { billing: 0.1, bug: 0.9 } },
      urgent: { type: 'yesNo', probability: 0.8 },
    });
    expect(r.outcome).toEqual({ status: 'suggested', selected: ['bug'] });
    expect(r.record.outcome).toEqual({ status: 'suggested', selected: ['bug'] });
    expect(r.answers?.topic.choice).toBe('bug');
  });

  it('fails open on a model error', async () => {
    const r = await decide(def, {
      input: 1,
      model: {
        invoke: async () => {
          throw new Error('boom');
        },
      },
    });
    expect(r.outcome).toEqual({ status: 'failed', reason: 'error' });
    expect(r.answers).toBeUndefined();
    expect(r.record.answers).toEqual({});
    expectFailedRecord(r, 'error');
    expect(r.record).toMatchObject({ name: 'route', version: '3' });
    expect('model' in r.record).toBe(false);
  });

  it('fails open with reason timeout when the model outlives timeoutMs', async () => {
    vi.useFakeTimers();
    const invoke = vi.fn(hanging.invoke);
    const pending = decide(def, { input: 1, model: { invoke }, timeoutMs: 50 });
    const signal = (invoke.mock.calls[0] as unknown[])[1] as { signal: AbortSignal };
    await vi.advanceTimersByTimeAsync(49);
    expect(signal.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = await pending;
    expectFailedRecord(r, 'timeout');
    expect(signal.signal.aborted).toBe(true);
  });

  it('records a timeout when the model ignores the abort and answers late', async () => {
    // The twin of the Python adecide test with a model that swallows its cancellation.
    vi.useFakeTimers();
    const model: DecisionModel = {
      invoke: () => new Promise((resolve) => setTimeout(() => resolve(goodResponse), 100)),
    };
    const pending = decide(def, { input: 1, model, timeoutMs: 20 });
    await vi.advanceTimersByTimeAsync(100);
    const r = await pending;
    expectFailedRecord(r, 'timeout');
    expect(r.error).toMatchObject({ name: 'TimeoutError' });
  });

  it('times out after 2000 ms by default', async () => {
    vi.useFakeTimers();
    let settled = false;
    const pending = decide(def, { input: 1, model: hanging }).then((r) => {
      settled = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(1999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expectFailedRecord(await pending, 'timeout');
  });

  it('fails open when the model factory throws', async () => {
    const r = await decide(def, {
      input: 1,
      model: () => {
        throw new Error('missing API key');
      },
    });
    expectFailedRecord(r, 'error');
  });

  it('fails open on a missing answer and on an undeclared option', async () => {
    const missing = await decide(def, {
      input: 1,
      model: modelReturning({ ...goodResponse, answers: { urgent: goodResponse.answers.urgent } }),
    });
    expectFailedRecord(missing, 'error');
    expect(missing.record).toMatchObject({ model: 'jev-1.16.0', requestId: 'req_1' });

    const undeclared = await decide(def, {
      input: 1,
      model: modelReturning({
        ...goodResponse,
        answers: {
          ...goodResponse.answers,
          topic: { type: 'choice', choice: 'refund', probabilities: { refund: 1 } },
        },
      }),
    });
    expectFailedRecord(undeclared, 'error');
  });

  // These two back the README sentence "On a failed record, `model` and
  // `requestId` are best-effort: they can be absent when the model library
  // rejects the answer before returning it."
  it('best-effort model fields: absent when the model library rejects before returning', async () => {
    const r = await decide(def, {
      input: 1,
      model: {
        invoke: async () => {
          throw new Error('the library rejected the answer');
        },
      },
    });
    expectFailedRecord(r, 'error');
    expect('model' in r.record).toBe(false);
    expect('requestId' in r.record).toBe(false);
    expect('inputTokens' in r.record).toBe(false);
  });

  it('best-effort model fields: kept when a returned response is then rejected', async () => {
    const r = await decide(def, {
      input: 1,
      model: modelReturning({
        model: 'jev-1.16.0',
        requestId: 'req_kept',
        usage: { input_tokens: 9 },
        answers: {
          ...goodResponse.answers,
          topic: { type: 'choice', choice: 'refund', probabilities: { refund: 1 } },
        },
      }),
    });
    expectFailedRecord(r, 'error');
    expect(r.record).toMatchObject({ model: 'jev-1.16.0', requestId: 'req_kept', inputTokens: 9 });
  });

  it('records a failure for a non-finite answer', async () => {
    const r = await decide(def, {
      input: 1,
      model: modelReturning({
        ...goodResponse,
        answers: { ...goodResponse.answers, urgent: { type: 'noul', noul: Number.NaN } },
      }),
    });
    expectFailedRecord(r, 'error');
    expect(String(r.error)).toMatch(/finite/);
  });

  it('fails open when resolve throws or returns a non-outcome', async () => {
    const throwing = await decide(
      {
        ...def,
        resolve: () => {
          throw new Error('policy bug');
        },
      },
      { input: 1, model: modelReturning(goodResponse) }
    );
    expectFailedRecord(throwing, 'error');

    for (const bad of [undefined, null, 'acted', { status: 'done' }, {}]) {
      const r = await decide(
        { ...def, resolve: () => bad as never },
        { input: 1, model: modelReturning(goodResponse) }
      );
      expectFailedRecord(r, 'error');
    }
  });

  describe('the error on the result', () => {
    it('is absent on success', async () => {
      const r = await decide(def, { input: 1, model: modelReturning(goodResponse) });
      expect('error' in r).toBe(false);
    });

    it('holds what the model threw', async () => {
      const boom = new Error('boom');
      const r = await decide(def, {
        input: 1,
        model: {
          invoke: async () => {
            throw boom;
          },
        },
      });
      expect(r.error).toBe(boom);
    });

    it('holds what the model factory threw, such as a missing key', async () => {
      const missing = new Error('missing API key');
      const r = await decide(def, {
        input: 1,
        model: () => {
          throw missing;
        },
      });
      expect(r.error).toBe(missing);
    });

    it('holds what resolve threw, and why a malformed answer was rejected', async () => {
      const bug = new Error('policy bug');
      const throwing = await decide(
        {
          ...def,
          resolve: () => {
            throw bug;
          },
        },
        { input: 1, model: modelReturning(goodResponse) }
      );
      expect(throwing.error).toBe(bug);
      const malformed = await decide(def, { input: 1, model: modelReturning({ answers: {} }) });
      expect(malformed.error).toBeInstanceOf(Error);
      expect((malformed.error as Error).message).toMatch(/"topic"/);
    });

    it('holds the timeout error on a timeout', async () => {
      vi.useFakeTimers();
      const pending = decide(def, { input: 1, model: hanging, timeoutMs: 50 });
      await vi.advanceTimersByTimeAsync(50);
      const r = await pending;
      expectFailedRecord(r, 'timeout');
      expect(r.error).toBeInstanceOf(Error);
      expect(r.error).toMatchObject({ name: 'TimeoutError', message: expect.stringMatching(/50 ms/) });
    });

    it('is never written to the record', async () => {
      const r = await decide(def, {
        input: 1,
        model: {
          invoke: async () => {
            throw new Error('SECRET-ERROR');
          },
        },
      });
      expect(Object.keys(r.record).sort()).toEqual(
        ['answers', 'at', 'id', 'latencyMs', 'name', 'outcome', 'site', 'version'].sort()
      );
      expect(JSON.stringify(r.record)).not.toContain('SECRET-ERROR');
    });
  });

  it('rethrows the caller abort and records nothing', async () => {
    const controller = new AbortController();
    const pending = decide(def, { input: 1, model: hanging, config: { signal: controller.signal } });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rethrows an abort that happened before the call, in both modes, without calling the model', async () => {
    const reason = new Error('caller gave up');
    const model = modelReturning(goodResponse);
    for (const onError of ['fallback', 'throw'] as const) {
      await expect(
        decide(def, { input: 1, model, onError, config: { signal: AbortSignal.abort(reason) } })
      ).rejects.toBe(reason);
    }
    expect(model.invoke).not.toHaveBeenCalled();
  });

  it('prefers the caller abort over the model error it causes', async () => {
    const controller = new AbortController();
    const model: DecisionModel = {
      invoke: (_request, config) =>
        new Promise((_resolve, reject) => {
          (config as { signal: AbortSignal }).signal.addEventListener('abort', () =>
            reject(new Error('request cancelled'))
          );
        }),
    };
    const pending = decide(def, { input: 1, model, config: { signal: controller.signal } });
    controller.abort(new Error('caller reason'));
    await expect(pending).rejects.toThrow('caller reason');
  });

  it('throws instead of failing open when onError is throw', async () => {
    const boom = new Error('boom');
    await expect(
      decide(def, {
        input: 1,
        onError: 'throw',
        model: {
          invoke: async () => {
            throw boom;
          },
        },
      })
    ).rejects.toBe(boom);

    await expect(
      decide(def, {
        input: 1,
        onError: 'throw',
        model: modelReturning({ ...goodResponse, answers: {} }),
      })
    ).rejects.toThrow(/"topic"/);

    vi.useFakeTimers();
    const pending = decide(def, { input: 1, onError: 'throw', model: hanging, timeoutMs: 10 });
    const assertion = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(10);
    await assertion;
  });

  it('includes questions only when includeQuestions is set', async () => {
    const without = await decide(def, { input: 1, model: modelReturning(goodResponse) });
    expect('questions' in without.record).toBe(false);
    const withQuestions = await decide(def, {
      input: 1,
      model: modelReturning(goodResponse),
      includeQuestions: true,
    });
    expect(withQuestions.record.questions).toEqual(def.questions);
    const recorded = withQuestions.record.questions as typeof def.questions;
    expect(recorded).not.toBe(def.questions);
    expect(recorded.topic).not.toBe(def.questions.topic);
    expect(recorded.topic.options).not.toBe(def.questions.topic.options);
    expect(recorded.urgent).not.toBe(def.questions.urgent);

    const scored = { name: 's', questions: { d: { type: 'score', ask: 'q', levels: ['a', 'b'] } } } as const;
    const s = await decide(scored, {
      input: 1,
      model: modelReturning({
        answers: { d: { type: 'score', score: 0.5, probabilities: { a: 0.5, b: 0.5 } } },
      }),
      includeQuestions: true,
    });
    const levels = (s.record.questions?.['d'] as { levels: readonly string[] }).levels;
    expect(levels).toEqual(['a', 'b']);
    expect(levels).not.toBe(scored.questions.d.levels);
  });

  it('records the question and the answer of a question whose id is __proto__', async () => {
    const special = {
      name: 'special',
      questions: JSON.parse('{"__proto__":{"type":"yesNo","ask":"Urgent?"}}') as Record<
        string,
        DecisionQuestion
      >,
    };
    const model = modelReturning({
      answers: JSON.parse('{"__proto__":{"type":"noul","noul":0.75}}') as Record<string, unknown>,
    });
    const { record } = await decide(special, { input: 1, model, includeQuestions: true });
    expect(record.outcome.status).not.toBe('failed');
    const sent = (model.invoke.mock.calls as unknown as unknown[][])[0]?.[0] as {
      questions: Record<string, unknown>;
    };
    expect(Object.keys(sent.questions)).toEqual(['__proto__']);
    const stored = JSON.parse(JSON.stringify(record)) as {
      answers: Record<string, unknown>;
      questions: Record<string, unknown>;
    };
    expect(Object.keys(stored.answers)).toEqual(['__proto__']);
    expect(stored.answers['__proto__']).toEqual({ type: 'yesNo', probability: 0.75 });
    expect(Object.keys(stored.questions)).toEqual(['__proto__']);
  });

  it('rejects when a factory aborts the caller before a model that never settles', async () => {
    const controller = new AbortController();
    const reason = new Error('aborted in factory');
    const pending = decide(def, {
      input: 1,
      timeoutMs: Infinity,
      config: { signal: controller.signal },
      model: () => {
        controller.abort(reason);
        return hanging;
      },
    });
    await expect(pending).rejects.toBe(reason);
  });

  it('rejects when invoke aborts the caller synchronously and never settles', async () => {
    const controller = new AbortController();
    const reason = new Error('aborted in invoke');
    const pending = decide(def, {
      input: 1,
      timeoutMs: Infinity,
      config: { signal: controller.signal },
      model: {
        invoke: () => {
          controller.abort(reason);
          return new Promise(() => undefined);
        },
      },
    });
    await expect(pending).rejects.toBe(reason);
  });

  it('sets no timer for a non-finite or oversized timeoutMs', async () => {
    vi.useFakeTimers();
    for (const timeoutMs of [Infinity, Number.NaN, 2 ** 31]) {
      const model: DecisionModel = {
        invoke: () => new Promise((resolve) => setTimeout(() => resolve(goodResponse), 10_000)),
      };
      const pending = decide(def, { input: 1, model, timeoutMs });
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await pending).outcome).toEqual({ status: 'acted' });
    }
  });

  it('rejects a zero or negative timeoutMs with a RangeError in both modes', async () => {
    const model = modelReturning(goodResponse);
    for (const onError of ['fallback', 'throw'] as const) {
      for (const timeoutMs of [0, -5]) {
        await expect(decide(def, { input: 1, model, timeoutMs, onError })).rejects.toBeInstanceOf(
          RangeError
        );
      }
    }
    expect(model.invoke).not.toHaveBeenCalled();
  });

  it('rethrows a caller abort in flight when onError is throw', async () => {
    const controller = new AbortController();
    const reason = new Error('caller gave up');
    const pending = decide(def, {
      input: 1,
      model: hanging,
      onError: 'throw',
      config: { signal: controller.signal },
    });
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });

  it("treats a model's own AbortError as an error, not an abort or a timeout", async () => {
    const r = await decide(def, {
      input: 1,
      config: { signal: new AbortController().signal },
      model: {
        invoke: async () => {
          throw new DOMException('upstream cancelled', 'AbortError');
        },
      },
    });
    expectFailedRecord(r, 'error');
  });

  it('leaves no unhandled rejection when the model rejects after the timeout', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      vi.useFakeTimers();
      const model: DecisionModel = {
        invoke: () =>
          new Promise((_resolve, reject) => setTimeout(() => reject(new Error('late')), 100)),
      };
      const pending = decide(def, { input: 1, model, timeoutMs: 10 });
      await vi.advanceTimersByTimeAsync(10);
      expectFailedRecord(await pending, 'timeout');
      await vi.advanceTimersByTimeAsync(100);
      vi.useRealTimers();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('omits optional keys that were not given', async () => {
    const r = await decide(
      { name: 'n', questions: { u: { type: 'yesNo', ask: 'q' } } },
      { input: 1, model: modelReturning({ answers: { u: { type: 'noul', noul: 1 } } }) }
    );
    expect(Object.keys(r.record).sort()).toEqual(
      ['answers', 'at', 'id', 'latencyMs', 'name', 'outcome', 'site'].sort()
    );
  });
});
