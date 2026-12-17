import {
  RELAXED_PATH_PATTERN,
  type MessageProcessor,
} from './engine.generated.js';
import {
  copyJson,
  copyModelValue,
  record,
  type Inbound,
  type Json,
  type FunctionCall,
  type Model,
} from './protocol.js';

import type { FunctionContract, RpcOptions } from './contracts.js';

type Request = Extract<
  Inbound,
  { callRendererFunction: unknown }
>['callRendererFunction'];
type Reply = Extract<Inbound, { agentFunctionResponse: unknown }>;

export function contract<T extends FunctionContract>(
  rules: readonly T[] | undefined,
  call: FunctionCall,
  caller: 'agentOnly' | 'rendererOnly'
) {
  const rule = rules?.find(
    (r) => r.catalogId === call.catalogId && r.name === call['@call']
  );
  // Only explicit, non-privileged contracts are available over this channel.
  if (!rule || rule.requiresUserActivation || rule.name.startsWith('@'))
    return undefined;
  const allowed = rule.allowedCallers ?? 'rendererOnly';
  if (allowed !== 'rendererOrAgent' && allowed !== caller) return undefined;
  return rule;
}

function resolveArgs(value: Json, read: (path: string) => unknown): Json {
  if (Array.isArray(value)) return value.map((item) => resolveArgs(item, read));
  if (!record(value)) return value;
  const path = value['@path'];
  if (typeof path === 'string' && Object.keys(value).length === 1) {
    if (!RELAXED_PATH_PATTERN.test(path)) throw Error('Invalid RPC path');
    return copyModelValue(read(path) ?? null);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (key.startsWith('@') && !key.startsWith('@@'))
        throw Error('Nested RPC directives are unavailable');
      return [
        key.startsWith('@@') ? key.slice(1) : key,
        resolveArgs(item, read),
      ];
    })
  );
}

export function rpcSession(
  processor: MessageProcessor,
  options: RpcOptions,
  send: (message: unknown) => void,
  enabled: boolean
) {
  const seen = new Set<string>();
  const pending = new Map<string, string>();
  const running = new Map<string, { surfaceId?: string; cancel: () => void }>();
  const timeout = options.timeoutMs ?? 30000;
  if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2147483647)
    throw Error('Invalid RPC timeout');
  let closed = false;
  function response(frame: Reply) {
    const id = frame.agentFunctionResponse.functionCallId;
    if (!pending.delete(id)) throw Error('Unknown or expired function call');
    processor.rpc.handleAgentFunctionResponse(frame);
  }
  async function callAgent(surfaceId: string, call: FunctionCall) {
    const request = copyJson(call) as FunctionCall;
    const rule = contract(options.agentFunctions, request, 'rendererOnly');
    if (
      !enabled ||
      closed ||
      !processor.getSurface(surfaceId) ||
      !rule ||
      !rule.acceptArgs(request.args ?? {})
    )
      throw Error('Unauthorized agent function');
    const functionCallId = globalThis.crypto.randomUUID();
    pending.set(functionCallId, surfaceId);
    try {
      const value = await processor.rpc.callAgentFunction<Json>(
        surfaceId,
        request,
        { functionCallId, timeoutMs: timeout }
      );
      if (!rule.acceptResult(value)) throw Error('Invalid agent result');
      return copyJson(value);
    } finally {
      pending.delete(functionCallId);
    }
  }
  function receive({ functionCallId, callFunction, surfaceId }: Request) {
    if (!enabled || closed) throw Error('No A2UI return channel');
    if (seen.has(functionCallId) || seen.size >= 10000)
      throw Error('Duplicate call or session call limit');
    seen.add(functionCallId);
    const surface =
      surfaceId === undefined ? undefined : processor.getSurface(surfaceId);
    function reply(result: object) {
      if (!closed)
        send({
          version: '1.0',
          rendererFunctionResponse: { functionCallId, ...result },
        });
    }
    const deny = (code: string) =>
      reply({ error: { code, message: 'Renderer function unavailable' } });
    const rule = contract(options.rendererFunctions, callFunction, 'agentOnly');
    if (!rule || (surfaceId !== undefined && !surface))
      return deny('INVALID_FUNCTION_CALL');
    let args: Model;
    try {
      args = Object.fromEntries(
        Object.entries(callFunction.args ?? {}).map(([name, value]) => [
          name,
          resolveArgs(value, (path) => surface?.dataModel.get(path)),
        ])
      );
      if (!rule.acceptArgs(args)) return deny('INVALID_FUNCTION_CALL');
    } catch {
      return deny('INVALID_FUNCTION_CALL');
    }
    let active = true;
    const timer = setTimeout(
      () =>
        settle({
          error: { code: 'TIMEOUT', message: 'Renderer function timed out' },
        }),
      timeout
    );
    function cancel() {
      active = false;
      clearTimeout(timer);
      running.delete(functionCallId);
    }
    function settle(result: object) {
      if (!active) return;
      cancel();
      if (!surface || !surface.disposed) reply(result);
    }
    running.set(functionCallId, {
      surfaceId,
      cancel: () => {
        cancel();
        deny('CANCELLED');
      },
    });
    const execute = async () => {
      try {
        const value = copyJson(await rule.run(args));
        if (!rule.acceptResult(value)) throw Error('Invalid result');
        return { value };
      } catch {
        return {
          error: {
            code: 'EXECUTION_ERROR',
            message: 'Renderer function failed',
          },
        };
      }
    };
    void execute().then(settle);
  }
  return {
    callAgent,
    receive,
    response,
    remove(id: string) {
      for (const [call, target] of pending)
        if (target === id) pending.delete(call);
      for (const task of running.values())
        if (task.surfaceId === id) task.cancel();
    },
    dispose() {
      closed = true;
      for (const task of running.values()) task.cancel();
      seen.clear();
      pending.clear();
    },
  };
}
