import { expect, it, vi } from 'vitest';
import { createA2uiRuntime, basicCatalogId, type Model } from './index.js';

const create = {
  version: '1.0',
  createSurface: {
    surfaceId: 's',
    catalogId: basicCatalogId,
    dataModel: { private: 'local' },
  },
};
const remove = { version: '1.0', deleteSurface: { surfaceId: 's' } };
const catalogId = 'example.tools';
const args = { n: 3 };
const callFunction = { catalogId, '@call': 'double', args };
const contract = {
  catalogId,
  name: 'double',
  allowedCallers: 'rendererOrAgent' as const,
  acceptArgs: (value: Model) => typeof value['n'] === 'number',
  acceptResult: (value: unknown) => typeof value === 'number',
};
const inbound = (id: string, call = callFunction, surfaceId?: string) => ({
  version: '1.0',
  callRendererFunction: {
    functionCallId: id,
    callFunction: call,
    ...(surfaceId ? { surfaceId } : {}),
  },
});
const reply = (id: string, value: unknown) => ({
  version: '1.0',
  agentFunctionResponse: { functionCallId: id, value },
});
it('refuses unknown catalogs, names, invalid args, privileged calls, replay and missing surfaces', async () => {
  const send = vi.fn(),
    run = vi.fn(() => 6);
  const r = createA2uiRuntime({
    send,
    rendererFunctions: [
      { ...contract, run },
      { ...contract, name: 'privileged', requiresUserActivation: true, run },
    ],
  });
  r.apply(create);
  r.apply(inbound('unknown', { ...callFunction, catalogId: 'untrusted' }));
  r.apply(inbound('missing', { ...callFunction, '@call': 'missing' }));
  r.apply(inbound('privileged', { ...callFunction, '@call': 'privileged' }));
  r.apply(inbound('args', { ...callFunction, args: { n: 'x' } as never }));
  r.apply(inbound('surface', callFunction, 'missing'));
  expect(run).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(5);
  r.apply(inbound('good'));
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(6));
  expect(send.mock.calls[5][0]).toEqual({
    version: '1.0',
    rendererFunctionResponse: { functionCallId: 'good', value: 6 },
  });
  expect(() => r.apply(inbound('good'))).toThrow();
  expect(run).toHaveBeenCalledTimes(1);
  const history = createA2uiRuntime({
    send,
    readOnly: true,
    rendererFunctions: [{ ...contract, run }],
  });
  history.apply(inbound('good'));
  expect(run).toHaveBeenCalledTimes(1);
  r.dispose();
  history.dispose();
});
it('refuses malformed pointers before invoking renderer functions with or without a surface', () => {
  const send = vi.fn();
  const run = vi.fn(() => 6);
  const runtime = createA2uiRuntime({
    send,
    rendererFunctions: [{ ...contract, acceptArgs: () => true, run }],
  });
  runtime.apply(create);
  for (const id of [undefined, 's']) {
    runtime.apply(
      inbound(
        id ?? 'global',
        { ...callFunction, args: { n: { '@path': '/bad~2' } } as never },
        id
      )
    );
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rendererFunctionResponse: expect.objectContaining({
          error: expect.objectContaining({ code: 'INVALID_FUNCTION_CALL' }),
        }),
      }),
      {}
    );
  }
  expect(run).not.toHaveBeenCalled();
  runtime.dispose();
});
it('validates return values, correlates out of order and cancels on deletion', async () => {
  const send = vi.fn();
  const r = createA2uiRuntime({ send, agentFunctions: [contract] });
  r.apply(create);
  const first = r.callAgent('s', callFunction);
  const second = r.callAgent('s', callFunction);
  const ids = send.mock.calls.map(([m]) => m.callAgentFunction.functionCallId);
  expect(ids).toHaveLength(2);
  r.apply(reply(ids[1], 6));
  r.apply(reply(ids[0], 'wrong'));
  await expect(first).rejects.toThrow();
  await expect(second).resolves.toBe(6);
  expect(() => r.apply(reply(ids[1], 6))).toThrow();
  const pending = r.callAgent('s', callFunction);
  r.apply(remove);
  r.apply(create);
  await expect(pending).rejects.toThrow();
  expect(() =>
    r.apply(reply(send.mock.calls[2][0].callAgentFunction.functionCallId, 6))
  ).toThrow();
  await expect(
    r.callAgent('s', { ...callFunction, catalogId: 'missing' })
  ).rejects.toThrow();
  r.dispose();
});
it('expires an unanswered agent call', async () => {
  const r = createA2uiRuntime({
    send: vi.fn(),
    agentFunctions: [contract],
    timeoutMs: 5,
  });
  r.apply(create);
  await expect(r.callAgent('s', callFunction)).rejects.toThrow();
  r.dispose();
});
it('does not deliver a renderer result to a replacement generation', async () => {
  const send = vi.fn();
  let finish!: (value: number) => void;
  const run = () =>
    new Promise<number>((resolve) => {
      finish = resolve;
    });
  const r = createA2uiRuntime({
    send,
    rendererFunctions: [{ ...contract, run }],
  });
  r.apply(create);
  r.apply(inbound('id', callFunction, 's'));
  r.apply(remove);
  r.apply(create);
  finish(6);
  await Promise.resolve();
  expect(
    send.mock.calls.some(([m]) => m.rendererFunctionResponse?.value === 6)
  ).toBe(false);
  r.dispose();
});
